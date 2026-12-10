"use client";
// Ajustes screen (AD-21, part 3b): three blocks with jump links, like Textos. Horarios: each day of the week with its
// arrival times as checkboxes (a tap turns one on or off, with undo); a day's sheet adds and deletes times. Mesas: the
// tables in order; a tap opens the generic form (EntityForm) with move up/down; tables are never deleted. Datos del
// local: the Config keys by block, each one a sheet with its form and the AD-4 / signature dish warnings. Everything
// writes under the `reservas` lock and the widget offers it on its next load.
import { useRef, useState } from "react";
import {
  addScheduleAction,
  deleteScheduleAction,
  moveTableAction,
  saveConfigAction,
  saveScheduleAction,
  saveTableAction,
  type SettingsActionError,
  type SettingsResponse,
} from "@/app/(panel)/panel/ajustes/actions";
import { emptyValues, type EntitySchema, type Values } from "@/features/content/schema";
import type { SettingsErrorDetail } from "@/features/settings/editor";
import {
  CONFIG_GROUPS,
  SCHEDULE_SCHEMA,
  TABLE_NEW_SCHEMA,
  TABLE_SCHEMA,
  configGroup,
  configWarnings,
  tableWarnings,
  weekdayName,
} from "@/features/settings/schemas";
import type { SettingsData, SettingsTable } from "@/lib/panel/settings";
import { EntityForm } from "./EntityForm";
import { usePanel } from "./PanelClient";
import { Sheet } from "./Sheet";
import { andList, fieldErrors, settingsErrorText } from "./settings-texts";
import { ERROR_BANNER, LOCALE_OPTION, SESSION_BANNER } from "./texts";

/** The new time's form: the day comes from the sheet that's open. */
const SCHEDULE_TIME_SCHEMA: EntitySchema = { ...SCHEDULE_SCHEMA, fields: SCHEDULE_SCHEMA.fields.filter((f) => f.name !== "dia_semana") };

type Target =
  | { kind: "day"; weekday: number; key: number; backTo: string }
  | { kind: "table"; id: string | null; key: number; backTo: string; base: Values }
  | { kind: "config"; group: string; key: number; backTo: string; base: Values };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

const NO_TIMES = "Sin horas: ese día no se reserva.";

const people = (n: unknown) => `${n} ${Number(n) === 1 ? "persona" : "personas"}`;
const tableSize = (v: Values) => (v.min_personas === v.max_personas ? people(v.max_personas) : `${v.min_personas} a ${people(v.max_personas)}`);

export function SettingsEditor({ data }: { data: SettingsData }) {
  const { execute, notify, showBanner } = usePanel();
  const [target, setTarget] = useState<Target | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [errorTexts, setErrorTexts] = useState<Record<string, string>>({});
  const [nextKey, setNextKey] = useState(1);
  /** Times being switched (`done`: saved), with what they show until the screen reads them again. */
  const [switching, setSwitching] = useState<Record<string, { on: boolean; done: boolean }>>({});
  const [seen, setSeen] = useState(data);
  /** Key of the open sheet: an answer that arrives after it closed (or after another one opened) doesn't touch it. */
  const openKey = useRef<number | null>(null);
  /** Time switches go one after the other: each one takes the bookings lock, so parallel taps would collide. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  // A new read (after a save or the 60 s refresh) replaces what the saved switches showed.
  if (seen !== data) {
    setSeen(data);
    setSwitching((s) => Object.fromEntries(Object.entries(s).filter(([, x]) => !x.done)));
  }
  const shownActive = (weekday: number, time: string, active: boolean) => switching[`${weekday}|${time}`]?.on ?? active;

  const resetForm = () => {
    setMessage(null);
    setInvalid([]);
    setErrorTexts({});
  };
  const open = (t: DistributiveOmit<Target, "key">) => {
    resetForm();
    openKey.current = nextKey;
    setTarget({ ...t, key: nextKey } as Target);
    setNextKey((k) => k + 1);
  };
  const close = () => {
    openKey.current = null;
    setTarget(null);
  };
  /**
   * Like `execute`, for the screen's quick actions (switches, delete, undo): an expired session and the spreadsheet down
   * raise the band; anything else, a busy lock included, is a toast with its own words. null: offline.
   */
  async function settle<R extends SettingsResponse<unknown>>(p: Promise<R>, name: string): Promise<R | null> {
    let r: R;
    try {
      r = await p;
    } catch {
      showBanner({ type: "error", text: ERROR_BANNER });
      return null;
    }
    if (r.ok) showBanner(null);
    else if (r.error === "session_expired") showBanner({ type: "session", text: SESSION_BANNER });
    else if (r.error === "service_unavailable") showBanner({ type: "error", text: ERROR_BANNER });
    else notify({ text: `${name}: ${settingsErrorText(r.error, r.detail)}`, priority: true });
    return r;
  }

  const showError = (error: SettingsActionError, detail?: SettingsErrorDetail) => {
    setInvalid(detail?.fields ?? []);
    setErrorTexts(fieldErrors(detail));
    setMessage(settingsErrorText(error, detail));
  };

  // ── Horarios ────────────────────────────────────────────────────────────────────────────────────

  function toggle(weekday: number, time: string, now: boolean, undo = false) {
    const k = `${weekday}|${time}`;
    if (switching[k] && !switching[k].done) return;
    const next = !now;
    setSwitching((s) => ({ ...s, [k]: { on: next, done: false } }));
    // Queued behind the previous switch: one locked write at a time.
    queue.current = queue.current.then(() => sendToggle(weekday, time, now, undo));
  }

  async function sendToggle(weekday: number, time: string, now: boolean, undo: boolean) {
    const k = `${weekday}|${time}`;
    const next = !now;
    const name = `${weekdayName(weekday)} ${time}`;
    const r = await settle(saveScheduleAction({ weekday, time }, { activo: next }, { activo: now }), name);
    if (!r?.ok) {
      setSwitching((s) => Object.fromEntries(Object.entries(s).filter(([x]) => x !== k)));
      return;
    }
    setSwitching((s) => (s[k] ? { ...s, [k]: { on: next, done: true } } : s));
    notify({
      text: `${name}: ${next ? "la web vuelve a ofrecerla" : "la web ya no la ofrece"}.`,
      priority: true,
      action: undo ? undefined : { label: "Deshacer", name: `Deshacer el cambio de ${name}`, fn: () => toggle(weekday, time, next, true) },
    });
  }

  async function addTime(weekday: number, values: Values, key: number) {
    setSending("add");
    resetForm();
    const r = await execute(addScheduleAction({ ...values, dia_semana: String(weekday) }));
    setSending(null);
    if (!r.ok) {
      // The sheet closed (or another opened) meanwhile: the error goes to a toast, never into another form.
      if (openKey.current !== key) return notify({ text: `${weekdayName(weekday)}: ${settingsErrorText(r.error, r.detail)}` });
      return showError(r.error, r.detail);
    }
    notify({ text: `${weekdayName(weekday)} ${r.data.time}: agregada.${values.activo === false ? " No se ofrece hasta que la tildes." : ""}` });
    if (openKey.current !== key) return;
    // The sheet stays open on the day, with an empty form: its list shows the new time when the screen reads again.
    setNextKey((n) => n + 1);
    setTarget((t) => (t && t.key === key ? { ...t, key: nextKey } : t));
    openKey.current = nextKey;
  }

  /** Deletes a time; errors go to a toast (the day's form below is for adding). Undo adds it back as it was shown. */
  async function removeTime(weekday: number, time: string, active: boolean) {
    const name = `${weekdayName(weekday)} ${time}`;
    setSending(`delete-${time}`);
    const r = await settle(deleteScheduleAction({ weekday, time }), name);
    setSending(null);
    if (!r?.ok) return;
    notify({
      text: `${name}: borrada. Las reservas ya hechas no cambian.`,
      priority: true,
      action: {
        label: "Deshacer",
        name: `Volver a agregar ${name}`,
        fn: async () => {
          const u = await settle(addScheduleAction({ dia_semana: String(weekday), hora: time, activo: active }), name);
          if (u?.ok) notify({ text: `${name}: volvió a agregarse.` });
        },
      },
    });
  }

  // ── Mesas ───────────────────────────────────────────────────────────────────────────────────────

  async function saveTable(t: Extract<Target, { kind: "table" }>, values: Values) {
    const still = () => openKey.current === t.key;
    setSending("save");
    resetForm();
    const r = await execute(saveTableAction(t.id, values, t.id === null ? undefined : t.base));
    setSending(null);
    if (!r.ok) {
      if (!still()) return notify({ text: settingsErrorText(r.error, r.detail) });
      return showError(r.error, r.detail);
    }
    if (still()) close();
    const name = String(values.nombre ?? "").trim() || `Mesa ${r.data.id}`;
    if (r.data.changed && !r.data.changed.length) return notify({ text: `${name}: no había cambios.` });
    notify({ text: `${name}: ${t.id === null ? "agregada" : "guardada"}.${values.activo === false ? " Está inactiva: no se asigna." : ""}` });
  }

  async function moveTable(t: Extract<Target, { kind: "table" }>, direction: "up" | "down") {
    if (!t.id) return;
    setSending(direction);
    setMessage(null);
    const r = await execute(moveTableAction(t.id, direction));
    setSending(null);
    if (!r.ok) return openKey.current === t.key ? setMessage(settingsErrorText(r.error, r.detail)) : notify({ text: settingsErrorText(r.error, r.detail) });
    notify({ text: !r.data.moved ? (direction === "up" ? "Ya está primera." : "Ya está última.") : direction === "up" ? "Subió un lugar." : "Bajó un lugar." });
  }

  // ── Config ──────────────────────────────────────────────────────────────────────────────────────

  async function saveConfig(t: Extract<Target, { kind: "config" }>, values: Values) {
    const still = () => openKey.current === t.key;
    setSending("save");
    resetForm();
    const r = await execute(saveConfigAction(t.group, values, t.base));
    setSending(null);
    const label = configGroup(t.group)?.label ?? "Datos del local";
    if (!r.ok) {
      if (!still()) return notify({ text: `${label}: ${settingsErrorText(r.error, r.detail)}` });
      return showError(r.error, r.detail);
    }
    if (still()) close();
    notify({ text: r.data.changed.length ? `${label}: guardado. La web lo usa en unos segundos.` : `${label}: no había cambios.` });
  }

  const dishLabel = (id: string) => data.options.dishes.find((o) => o.value === id)?.label ?? id;
  const maxPerBooking = Number(data.config.max_personas_reserva);
  const mismatch = data.largest > 0 && data.largest !== maxPerBooking;

  function configPreview(group: string): string {
    const c = data.config;
    switch (group) {
      case "bookings":
        return `Hasta ${people(c.max_personas_reserva)}, tolerancia de ${c.tolerancia_min} min, ${c.dias_reserva_max} días hacia adelante, ${c.minutos_anticipacion_min} min de anticipación.`;
      case "contact": {
        const parts = [c.mail_restaurante, c.whatsapp, c.instagram ? `@${String(c.instagram).replace(/^@/, "")}` : ""].map(String).filter(Boolean);
        return parts.length ? parts.join(", ") : "Sin cargar.";
      }
      case "hours":
        return String(c.horario_atencion_es || "Sin cargar.");
      case "languages":
        return `${andList(data.locales.map((l) => LOCALE_OPTION[l]))}.`;
      default:
        return c.plato_destacado ? dishLabel(String(c.plato_destacado)) : "Ninguno.";
    }
  }

  // ── Sheets ──────────────────────────────────────────────────────────────────────────────────────

  function daySheet(t: Extract<Target, { kind: "day" }>) {
    const day = data.days.find((d) => d.weekday === t.weekday);
    const times = day?.times ?? [];
    return (
      <Sheet title={weekdayName(t.weekday)} subtitle={<p className="pn-sheet-meta">Horas de llegada</p>} onClose={close} backTo={t.backTo} view="form">
        {times.length ? (
          <ul className="pn-time-list">
            {times.map((h) => (
              <li key={h.time}>
                <span className="pn-time-name">{h.time}</span>
                {!shownActive(t.weekday, h.time, h.active) ? <span className="pn-tag">no se ofrece</span> : null}
                <button
                  type="button"
                  className="pn-link-button pn-text-alert"
                  aria-disabled={sending !== null || undefined}
                  onClick={() => sending === null && void removeTime(t.weekday, h.time, shownActive(t.weekday, h.time, h.active))}
                >
                  {sending === `delete-${h.time}` ? "Borrando…" : "Borrar"}
                  <span className="sr-only"> las {h.time}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pn-empty">{NO_TIMES}</p>
        )}
        <p className="pn-help">Borrar una hora no cambia las reservas que ya están hechas.</p>
        <h3 className="pn-sheet-subhead">Agregar una hora</h3>
        <EntityForm
          key={t.key}
          schema={SCHEDULE_TIME_SCHEMA}
          initial={emptyValues(SCHEDULE_TIME_SCHEMA)}
          photoUpload={false}
          invalid={invalid}
          errorTexts={errorTexts}
          message={message}
          sending={sending === "add"}
          submitLabel="Agregar hora"
          onSubmit={(v) => sending === null && void addTime(t.weekday, v, t.key)}
          onPhotoError={(text) => notify({ text })}
        />
      </Sheet>
    );
  }

  function configSheet(t: Extract<Target, { kind: "config" }>) {
    const g = configGroup(t.group);
    if (!g) return null;
    return (
      <Sheet title={g.label} subtitle={<p className="pn-sheet-meta">Datos del local</p>} onClose={close} backTo={t.backTo} view="form">
        <EntityForm
          key={t.key}
          schema={g.schema}
          initial={t.base}
          options={{ dishes: data.options.dishes }}
          locales={data.locales}
          photoUpload={false}
          invalid={invalid}
          errorTexts={errorTexts}
          message={message}
          sending={sending === "save"}
          submitLabel="Guardar"
          emptyHelp={g.id === "hours" ? "Si dejás un idioma vacío, la web muestra el horario en español." : undefined}
          warnings={(v) => configWarnings(v, { largest: data.largest, hiddenDishes: data.hiddenDishes })}
          onSubmit={(v) => sending === null && void saveConfig(t, v)}
          onPhotoError={(text) => notify({ text })}
        />
      </Sheet>
    );
  }

  return (
    <>
      <nav className="pn-jump" aria-label="Bloques de ajustes">
        <a href="#block-hours">Horarios</a>
        <a href="#block-tables">Mesas</a>
        <a href="#block-details">Datos del local</a>
      </nav>

      {data.problems.length ? (
        <p className="pn-help pn-settings-problems" role="note">
          {andList(data.problems.map((p) => `${p.count === 1 ? "1 fila" : `${p.count} filas`} de ${p.sheet}`))} con problemas en la planilla{" "}
          {data.problems.reduce((n, p) => n + p.count, 0) === 1 ? "no se ve acá. Está en Avisos." : "no se ven acá. Están en Avisos."}
        </p>
      ) : null}

      <section id="block-hours" className="pn-copy-group" aria-labelledby="h-block-hours">
        <div className="pn-menu-head">
          <h2 id="h-block-hours">Horarios</h2>
        </div>
        <p className="pn-help">Las horas de llegada que la web ofrece cada día. Tocá una para dejar de ofrecerla (o volver a ofrecerla).</p>
        <ul className="pn-days-list">
          {data.days.map((d) => (
            <li key={d.weekday} className="pn-day-row">
              <div className="pn-day-head">
                <h3>{d.label}</h3>
                <button type="button" id={`day-${d.weekday}`} className="pn-link-button" onClick={() => open({ kind: "day", weekday: d.weekday, backTo: `day-${d.weekday}` })}>
                  Agregar o borrar<span className="sr-only"> horas del {d.label.toLowerCase()}</span>
                </button>
              </div>
              {d.times.length ? (
                <div className="pn-times" role="group" aria-label={`Horas del ${d.label.toLowerCase()}`}>
                  {d.times.map((h) => {
                    const on = shownActive(d.weekday, h.time, h.active);
                    return (
                      <label key={h.time} className={`pn-time${on ? "" : " pn-time-off"}`}>
                        <input type="checkbox" checked={on} onChange={() => void toggle(d.weekday, h.time, on)} />
                        <span>{h.time}</span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <p className="pn-empty">{NO_TIMES}</p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section id="block-tables" className="pn-copy-group" aria-labelledby="h-block-tables">
        <div className="pn-menu-head">
          <h2 id="h-block-tables">Mesas</h2>
          <button type="button" id="new-table" className="pn-button pn-button-light pn-button-small" onClick={() => open({ kind: "table", id: null, backTo: "new-table", base: emptyValues(TABLE_NEW_SCHEMA) })}>
            Nueva mesa
          </button>
        </div>
        {data.tables.length ? (
          <ul className="pn-copy-list">
            {data.tables.map((t) => {
              const off = t.values.activo !== true;
              return (
                <li key={t.id}>
                  <button type="button" id={`table-${t.id}`} className={`pn-copy-item${off ? " pn-dish-hidden" : ""}`} onClick={() => open({ kind: "table", id: t.id, backTo: `table-${t.id}`, base: t.values })}>
                    <span className="pn-item-name">{t.name}</span>
                    <span className="pn-dish-meta">
                      <span>{tableSize(t.values)}</span>
                      {off || t.values.web !== true || t.values.compartida === true ? (
                        <span className="pn-marks">
                          {off ? <span className="pn-tag">inactiva</span> : null}
                          {t.values.web !== true ? <span className="pn-tag">solo panel</span> : null}
                          {t.values.compartida === true ? <span className="pn-tag">compartida</span> : null}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="pn-empty">Todavía no hay mesas.</p>
        )}
      </section>

      <section id="block-details" className="pn-copy-group" aria-labelledby="h-block-details">
        <div className="pn-menu-head">
          <h2 id="h-block-details">Datos del local</h2>
        </div>
        <ul className="pn-copy-list">
          {CONFIG_GROUPS.map((g) => {
            const alert = g.id === "bookings" ? mismatch : g.id === "featured" ? data.hiddenDishes.includes(String(data.config.plato_destacado)) : false;
            return (
              <li key={g.id}>
                <button
                  type="button"
                  id={`config-${g.id}`}
                  className="pn-copy-item"
                  onClick={() => open({ kind: "config", group: g.id, backTo: `config-${g.id}`, base: Object.fromEntries(Object.keys(emptyValues(g.schema)).map((c) => [c, data.config[c] ?? ""])) })}
                >
                  <span className="pn-copy-label">
                    {g.label}
                    {alert ? (
                      <span className="pn-marks">
                        <span className="pn-tag pn-tag-alert">{g.id === "bookings" ? `la mesa web más grande es para ${data.largest}` : "oculto en la carta"}</span>
                      </span>
                    ) : null}
                  </span>
                  <span className="pn-copy-preview">{configPreview(g.id)}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="pn-help">Los mails con acceso al panel y a la carta se cambian solo en la planilla.</p>
      </section>

      {target?.kind === "day" ? daySheet(target) : null}
      {target?.kind === "table" ? (
        <TableSheet
          target={target}
          data={data}
          sending={sending}
          message={message}
          invalid={invalid}
          errorTexts={errorTexts}
          onClose={close}
          onSave={(v) => sending === null && void saveTable(target, v)}
          onMove={(d) => sending === null && void moveTable(target, d)}
          onPhotoError={(text) => notify({ text })}
        />
      ) : null}
      {target?.kind === "config" ? configSheet(target) : null}
    </>
  );
}

function TableSheet(p: {
  target: Extract<Target, { kind: "table" }>;
  data: SettingsData;
  sending: string | null;
  message: string | null;
  invalid: string[];
  errorTexts: Record<string, string>;
  onClose: () => void;
  onSave: (v: Values) => void;
  onMove: (d: "up" | "down") => void;
  onPhotoError: (text: string) => void;
}) {
  const { target: t, data } = p;
  const isNew = t.id === null;
  const position = isNew ? -1 : data.tables.findIndex((x) => x.id === t.id);
  const table: SettingsTable | undefined = data.tables[position];
  const others = data.tables.filter((x) => x.id !== t.id).map((x) => ({ active: x.values.activo === true, web: x.values.web === true, maxPartySize: Number(x.values.max_personas) }));
  const maxPerBooking = Number(data.config.max_personas_reserva);
  /** The table left the list (deleted or its id changed in the sheet): no moving it. */
  const gone = !isNew && position < 0;
  const busy = p.sending !== null || gone;
  return (
    <Sheet title={isNew ? "Nueva mesa" : (table?.name ?? `Mesa ${t.id}`)} subtitle={isNew || !table || table.name === `Mesa ${t.id}` ? null : <p className="pn-sheet-meta">Mesa {t.id}</p>} onClose={p.onClose} backTo={t.backTo} view="form">
      <EntityForm
        key={t.key}
        schema={isNew ? TABLE_NEW_SCHEMA : TABLE_SCHEMA}
        initial={t.base}
        options={{ tablePhotos: data.options.tablePhotos }}
        photoUpload={false}
        invalid={p.invalid}
        errorTexts={p.errorTexts}
        message={p.message}
        sending={p.sending === "save"}
        submitLabel={isNew ? "Agregar mesa" : "Guardar"}
        warnings={(v) => tableWarnings(v, others, maxPerBooking)}
        onSubmit={p.onSave}
        onPhotoError={p.onPhotoError}
      >
        {!isNew ? (
          <div className="pn-sheet-more">
            <div className="pn-field">
              <span className="pn-more-label" id={`order-${t.key}`}>
                {gone ? "Esta mesa ya no está en la lista." : `Lugar en la lista: ${position + 1} de ${data.tables.length}`}
              </span>
              <div className="pn-button-row" role="group" aria-labelledby={`order-${t.key}`}>
                <button type="button" className="pn-button pn-button-light pn-button-small" aria-disabled={busy || position <= 0 || undefined} onClick={() => !busy && position > 0 && p.onMove("up")}>
                  {p.sending === "up" ? "Subiendo…" : "Subir"}
                </button>
                <button
                  type="button"
                  className="pn-button pn-button-light pn-button-small"
                  aria-disabled={busy || position >= data.tables.length - 1 || undefined}
                  onClick={() => !busy && position < data.tables.length - 1 && p.onMove("down")}
                >
                  {p.sending === "down" ? "Bajando…" : "Bajar"}
                </button>
              </div>
            </div>
            <p className="pn-help">El orden decide qué mesa se asigna primero cuando dos sirven igual.</p>
          </div>
        ) : null}
      </EntityForm>
    </Sheet>
  );
}
