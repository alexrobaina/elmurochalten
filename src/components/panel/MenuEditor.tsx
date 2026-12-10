"use client";
// Carta screen (AD-21): sections in order with their dishes (thumbnail, price, hidden, missing translations). A tap
// opens the sheet with the generic form (EntityForm, from the schema), move up/down and delete with confirmation.
// Saving writes the spreadsheet under the `carta` lock; the photo is uploaded right after, with the dish's id.
import { useRef, useState } from "react";
import { deleteMenuItemAction, moveMenuItemAction, saveMenuItemAction, uploadDishPhotoAction, type MenuActionError } from "@/app/(panel)/panel/carta/actions";
import { DISH_SCHEMA, SECTION_SCHEMA, emptyValues, type EntitySchema, type Values } from "@/features/content/schema";
import type { MenuKind } from "@/features/menu/port";
import type { EditorData, EditorDish, EditorSection } from "@/lib/panel/menu";
import type { Locale } from "@/lib/i18n";
import { formatPrice } from "@/lib/money";
import { EntityForm, type PendingPhoto, type TranslateOutcome } from "./EntityForm";
import { andList, LOCALE_TAG } from "./locale-names";
import { usePanel } from "./PanelClient";
import { Sheet } from "./Sheet";
import { ERROR_BANNER, LOCALE_NOT_MIGRATED } from "./texts";
import { useTranslate } from "./translate";

type Target = {
  kind: MenuKind;
  /** null: new. Becomes the new id once created (if the photo then fails, saving again only retries the photo). */
  id: string | null;
  /** New dish: its section. */
  sectionId?: string;
  view: "form" | "delete";
  backTo: string;
  /** Remounts the form only when another item is opened. */
  key: number;
  /** The values the form opened with: an edit writes only what changed against them (not what changed in the sheet). */
  base: Values;
};

const SCHEMA: Record<MenuKind, EntitySchema> = { section: SECTION_SCHEMA, dish: DISH_SCHEMA };
/** "falta EN", "falta EN y FR", "falta EN, DE y PT". */
export const missingText = (missing: Locale[]) => (missing.length ? `falta ${andList(missing.map((l) => LOCALE_TAG[l]))}` : "");

const nameOf = (v: Values) => String(v.nombre_es ?? "");

function fieldLabel(schema: EntitySchema, column: string): string {
  const f = schema.fields.find((x) => x.name === column || (x.localized && column.startsWith(`${x.name}_`)));
  if (!f) return column;
  const l = f.localized ? (column.slice(f.name.length + 1) as Locale) : null;
  return `${f.label.toLowerCase()}${l && l !== "es" ? ` en ${LOCALE_TAG[l]}` : ""}`;
}

export function menuErrorText(error: MenuActionError, kind: MenuKind, fields: string[] = []): string {
  switch (error) {
    case "invalid_data": {
      const names = fields.map((c) => fieldLabel(SCHEMA[kind], c));
      if (!names.length) return "Revisá los datos.";
      return names.length === 1 ? `Revisá el dato: ${names[0]}.` : `Revisá ${names.length} datos: ${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}.`;
    }
    case "not_found":
      return kind === "dish" ? "Ese plato ya no está en la planilla: alguien lo borró. Cerrá y volvé a abrir la carta." : "Esa sección ya no está en la planilla. Cerrá y volvé a abrir la carta.";
    case "sheet_missing":
      return LOCALE_NOT_MIGRATED;
    case "section_not_empty":
      return "Esta sección tiene platos: primero pasalos a otra sección o borralos.";
    case "no_access":
      return "Tu mail no tiene acceso a la carta.";
    case "invalid_photo":
      return "Esa foto no sirve: tiene que ser JPG, PNG o WebP de hasta 4 MB.";
    case "photo_store_unavailable":
      return "No pudimos subir la foto. Probá de nuevo en un rato.";
    default:
      return ERROR_BANNER;
  }
}

/** `canTranslate`: the server has a translator (ANTHROPIC_API_KEY), so the form offers "Traducir lo que falta". */
export function MenuEditor({ data, canTranslate = false }: { data: EditorData; canTranslate?: boolean }) {
  const { execute, notify } = usePanel();
  const translate = useTranslate();
  const [target, setTarget] = useState<Target | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [nextKey, setNextKey] = useState(1);
  /** Key of the open sheet: an answer that arrives after it closed (or after another item opened) doesn't touch it. */
  const openKey = useRef<number | null>(null);

  const sections = data.sections;
  const realSections = sections.filter((s) => s.id);
  const open = (t: Omit<Target, "view" | "key" | "base">) => {
    setMessage(null);
    setInvalid([]);
    openKey.current = nextKey;
    setTarget({ ...t, view: "form", key: nextKey, base: initialValues(t) });
    setNextKey((k) => k + 1);
  };
  const close = () => {
    openKey.current = null;
    setTarget(null);
  };

  /** What the form opens with: the item's values, or empty ones for a new item. */
  function initialValues(t: Pick<Target, "kind" | "id" | "sectionId">): Values {
    if (t.kind === "section") return sections.find((s) => s.id === t.id && t.id)?.values ?? emptyValues(SECTION_SCHEMA);
    for (const s of sections) {
      const dish = s.dishes.find((d) => d.id === t.id);
      if (dish) return dish.values;
    }
    return { ...emptyValues(DISH_SCHEMA), seccion_id: t.sectionId ?? realSections[0]?.id ?? "" };
  }

  /** Shown on the site: visible, and for a dish, in a visible section that exists. */
  const showsOnSite = (kind: MenuKind, v: Values) =>
    v.visible !== false && (kind === "section" || realSections.some((s) => s.id === v.seccion_id && s.values.visible !== false));

  const find = (t: Target): { section?: EditorSection; dish?: EditorDish; siblings: { id: string }[] } => {
    if (t.kind === "section") return { section: sections.find((s) => s.id === t.id), siblings: realSections };
    for (const s of sections) {
      const dish = s.dishes.find((d) => d.id === t.id);
      if (dish) return { section: s, dish, siblings: s.dishes };
    }
    return { section: sections.find((s) => s.id === t.sectionId), siblings: [] };
  };

  async function save(t: Target, values: Values, photo: PendingPhoto | null) {
    const still = () => openKey.current === t.key;
    setSending("save");
    setMessage(null);
    setInvalid([]);
    const r = await execute(saveMenuItemAction(t.kind, t.id, values, t.id === null ? undefined : t.base));
    if (!r.ok) {
      setSending(null);
      if (!still()) return notify({ text: menuErrorText(r.error, t.kind, r.detail?.fields) });
      setInvalid(r.detail?.fields ?? []);
      setMessage(menuErrorText(r.error, t.kind, r.detail?.fields));
      return;
    }
    const id = r.data.id;
    // From here the sheet edits what was just saved: a retry only sends what changes after this.
    if (still()) setTarget((x) => (x && x.key === t.key ? { ...x, id, base: values } : x));
    if (photo) {
      const form = new FormData();
      form.set("dishId", id);
      form.set("photo", photo.blob, "foto.jpg");
      const u = await execute(uploadDishPhotoAction(form));
      if (!u.ok) {
        // The texts are saved; the sheet stays open on the saved item, with the photo still pending.
        setSending(null);
        if (still()) setMessage(`${t.id === null ? "Lo creamos" : "Guardamos los textos"}, pero no la foto. ${menuErrorText(u.error, "dish")}`);
        notify({ text: `${nameOf(values)}: la foto no se subió.` });
        return;
      }
    }
    setSending(null);
    if (still()) close();
    const done = `${nameOf(values)}: ${t.id === null ? "agregado" : "guardado"}.`;
    notify({ text: showsOnSite(t.kind, values) ? `${done} La web ya lo muestra.` : `${done} Está oculto: no se ve en la web.` });
  }

  async function move(t: Target, direction: "up" | "down") {
    if (!t.id) return;
    setSending(direction);
    setMessage(null);
    const r = await execute(moveMenuItemAction(t.kind, t.id, direction));
    setSending(null);
    if (!r.ok) return openKey.current === t.key ? setMessage(menuErrorText(r.error, t.kind)) : undefined;
    notify({ text: !r.data.moved ? (direction === "up" ? "Ya está primero." : "Ya está último.") : direction === "up" ? "Subió un lugar." : "Bajó un lugar." });
  }

  async function remove(t: Target, name: string) {
    if (!t.id) return;
    setSending("delete");
    setMessage(null);
    const r = await execute(deleteMenuItemAction(t.kind, t.id));
    setSending(null);
    if (openKey.current !== t.key) return;
    if (!r.ok) return setMessage(menuErrorText(r.error, t.kind));
    close();
    notify({ text: `${name}: borrado de la carta.` });
  }

  const sheet = target ? find(target) : null;

  return (
    <>
      <div className="pn-button-row pn-menu-top">
        <button type="button" id="new-section" className="pn-button pn-button-light" onClick={() => open({ kind: "section", id: null, backTo: "new-section" })}>
          Nueva sección
        </button>
      </div>

      {sections.length === 0 ? <p className="pn-empty">Todavía no hay secciones. Empezá por una: Entradas, Principales…</p> : null}

      {sections.map((s) => {
        const hidden = s.values.visible === false;
        return (
          <section key={s.id || "orphans"} className={`pn-menu-section${hidden ? " pn-menu-hidden" : ""}`} aria-labelledby={`h-${s.id || "orphans"}`}>
            <div className="pn-menu-head">
              <div className="pn-menu-title">
                <h2 id={`h-${s.id || "orphans"}`}>{nameOf(s.values)}</h2>
                <Marks hidden={hidden} hiddenText="oculta" missing={s.missing} />
              </div>
              {s.id ? (
                <button type="button" id={`section-${s.id}`} className="pn-button pn-button-light pn-button-small" onClick={() => open({ kind: "section", id: s.id, backTo: `section-${s.id}` })}>
                  Editar<span className="sr-only"> la sección {nameOf(s.values)}</span>
                </button>
              ) : null}
            </div>
            {!s.id ? <p className="pn-help">Su sección ya no está en la planilla. Abrilos y elegí otra.</p> : null}
            {s.dishes.length ? (
              <ul className="pn-dishes">
                {s.dishes.map((d) => {
                  const off = d.values.visible === false;
                  return (
                    <li key={d.id}>
                      <button type="button" id={`dish-${d.id}`} className={`pn-dish${off ? " pn-dish-hidden" : ""}`} onClick={() => open({ kind: "dish", id: d.id, backTo: `dish-${d.id}` })}>
                        <span className="pn-thumb" aria-hidden="true">
                          {/* eslint-disable-next-line @next/next/no-img-element -- 480 px variant, already optimized */}
                          {d.thumb ? <img src={d.thumb} alt="" loading="lazy" decoding="async" /> : null}
                        </span>
                        <span className="pn-dish-text">
                          <span className="pn-item-name">{nameOf(d.values)}</span>
                          <span className="pn-dish-meta">
                            <span className="pn-price">{formatPrice(Number(d.values.precio) || 0)}</span>
                            <Marks hidden={off} hiddenText="oculto" missing={d.missing} />
                            {!d.thumb ? <span className="sr-only">, sin foto</span> : null}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : s.id ? (
              <p className="pn-empty">Sin platos todavía.</p>
            ) : null}
            {s.id ? (
              <button type="button" id={`add-${s.id}`} className="pn-add" onClick={() => open({ kind: "dish", id: null, sectionId: s.id, backTo: `add-${s.id}` })}>
                Agregar plato<span className="sr-only"> en {nameOf(s.values)}</span>
              </button>
            ) : null}
          </section>
        );
      })}

      {target && sheet ? (
        <MenuSheet
          target={target}
          name={target.kind === "section" ? nameOf(sheet.section?.values ?? {}) : nameOf(sheet.dish?.values ?? {})}
          sectionName={sheet.section ? nameOf(sheet.section.values) : ""}
          dishCount={target.kind === "section" ? (sheet.section?.dishes.length ?? 0) : 0}
          position={target.id ? sheet.siblings.findIndex((x) => x.id === target.id) : -1}
          total={sheet.siblings.length}
          initial={target.base}
          thumb={sheet.dish?.thumb}
          options={{ sections: realSections.map((x) => ({ value: x.id, label: nameOf(x.values) })) }}
          photoUpload={data.photoUpload}
          locales={data.locales}
          sending={sending}
          message={message}
          invalid={invalid}
          onClose={close}
          onView={(view) => {
            setMessage(null);
            setTarget((x) => (x ? { ...x, view } : x));
          }}
          onSave={(v, p) => void save(target, v, p)}
          onMove={(d) => void move(target, d)}
          onDelete={(name) => void remove(target, name)}
          onPhotoError={(text) => notify({ text })}
          onTranslate={canTranslate ? translate(target.kind) : undefined}
        />
      ) : null}
    </>
  );
}

function Marks({ hidden, hiddenText, missing }: { hidden: boolean; hiddenText: string; missing: Locale[] }) {
  if (!hidden && !missing.length) return null;
  return (
    <span className="pn-marks">
      {hidden ? <span className="pn-tag">{hiddenText}</span> : null}
      {missing.length ? <span className="pn-tag pn-tag-alert">{missingText(missing)}</span> : null}
    </span>
  );
}

function MenuSheet(p: {
  target: Target;
  name: string;
  sectionName: string;
  dishCount: number;
  position: number;
  total: number;
  initial: Values;
  thumb?: string;
  options: Record<string, { value: string; label: string }[]>;
  photoUpload: boolean;
  /** The site's enabled languages: the form's tabs (AD-9). */
  locales: Locale[];
  sending: string | null;
  message: string | null;
  invalid: string[];
  onClose: () => void;
  onView: (v: Target["view"]) => void;
  onSave: (v: Values, photo: PendingPhoto | null) => void;
  onMove: (d: "up" | "down") => void;
  onDelete: (name: string) => void;
  onPhotoError: (text: string) => void;
  onTranslate?: (values: Values, locales: readonly Locale[]) => Promise<TranslateOutcome>;
}) {
  const { target: t } = p;
  const isNew = t.id === null;
  const what = t.kind === "section" ? "sección" : "plato";
  const title = isNew ? (t.kind === "section" ? "Nueva sección" : "Nuevo plato") : p.name || (t.kind === "section" ? "Sección" : "Plato");
  const subtitle = t.kind === "dish" && p.sectionName ? <p className="pn-sheet-meta">{isNew ? `En ${p.sectionName}` : p.sectionName}</p> : null;
  const busy = p.sending !== null;

  if (t.view === "delete") {
    const blocked = t.kind === "section" && p.dishCount > 0;
    return (
      <Sheet title={`Borrar ${p.name}`} onClose={p.onClose} backTo={t.backTo} view="delete">
        <div className="pn-confirm">
          <p>
            {blocked
              ? `Esta sección tiene ${p.dishCount === 1 ? "1 plato" : `${p.dishCount} platos`}. Para borrarla, primero pasalos a otra sección o borralos.`
              : `Sale de la carta y de la planilla, en todos los idiomas${t.kind === "dish" ? ", con su foto" : ""}. No se puede deshacer: si solo querés que no se vea, destildá "Se ve en la carta".`}
          </p>
          {p.message ? (
            <p className="pn-message" role="alert">
              {p.message}
            </p>
          ) : null}
          <div className="pn-button-row">
            {!blocked ? (
              <button type="button" className="pn-button pn-button-danger" aria-disabled={busy || undefined} onClick={() => !busy && p.onDelete(p.name)}>
                {p.sending === "delete" ? "Borrando…" : `Borrar ${what}`}
              </button>
            ) : null}
            <button type="button" className="pn-button pn-button-light" onClick={() => p.onView("form")}>
              Volver
            </button>
          </div>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title={title} subtitle={subtitle} onClose={p.onClose} backTo={t.backTo} view="form">
      <EntityForm
        key={t.key}
        schema={SCHEMA[t.kind]}
        initial={p.initial}
        options={p.options}
        photoThumb={p.thumb}
        photoUpload={p.photoUpload}
        locales={p.locales}
        invalid={p.invalid}
        message={p.message}
        sending={p.sending === "save"}
        submitLabel={isNew ? `Agregar ${what}` : "Guardar"}
        onSubmit={(v, photo) => !busy && p.onSave(v, photo)}
        onPhotoError={p.onPhotoError}
        onTranslate={p.onTranslate}
      >
        {!isNew ? (
          <div className="pn-sheet-more">
            <div className="pn-field">
              <span className="pn-more-label" id={`order-${t.key}`}>
                Lugar en {t.kind === "section" ? "la carta" : "la sección"}: {p.position + 1} de {p.total}
              </span>
              <div className="pn-button-row" role="group" aria-labelledby={`order-${t.key}`}>
                <button type="button" className="pn-button pn-button-light pn-button-small" aria-disabled={busy || p.position <= 0 || undefined} onClick={() => !busy && p.position > 0 && p.onMove("up")}>
                  {p.sending === "up" ? "Subiendo…" : "Subir"}
                </button>
                <button type="button" className="pn-button pn-button-light pn-button-small" aria-disabled={busy || p.position >= p.total - 1 || undefined} onClick={() => !busy && p.position < p.total - 1 && p.onMove("down")}>
                  {p.sending === "down" ? "Bajando…" : "Bajar"}
                </button>
              </div>
            </div>
            <button type="button" className="pn-link-button pn-text-alert" onClick={() => p.onView("delete")}>
              Borrar {what}
            </button>
          </div>
        ) : null}
      </EntityForm>
    </Sheet>
  );
}
