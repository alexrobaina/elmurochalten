// The settings editor (AD-21, part 3b) over the local adapter (Horarios, Mesas and Config in memory, with the sheet's
// shape) and the in-memory lock: the spec's I/O matrix. What the widget offers comes from the same reads it uses.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bookingsRepo, configRepo, localSheet, resetLocal, schedulesRepo, settingsWriter } from "@/adapters/local";
import { memoryLock } from "@/adapters/lock/memory";
import { lockKey } from "@/features/bookings/lock";
import { queryAvailability } from "@/features/bookings/tables";
import { getConfig } from "@/features/config/service";
import type { Values } from "@/features/content/schema";
import { addDays, chaltenDate, weekday } from "@/lib/dates";
import { addSchedule, configValues, createTable, deleteSchedule, moveTable, saveConfig, saveSchedule, saveTable, tableValues, validConfigValues, validNewSchedule, validTableValues, type SettingsEditorDeps } from "./editor";
import type { SettingsWriter } from "./port";

const deps = (over: Partial<SettingsEditorDeps> = {}): SettingsEditorDeps => ({ lock: memoryLock(), environment: "test", writer: settingsWriter, lockWaitMs: 100, ...over });

const header = (sheet: "Horarios" | "Mesas" | "Config") => localSheet(sheet)[0].map(String);
const scheduleRow = (day: number, time: string) => localSheet("Horarios").find((r) => r[0] === day && r[1] === time);
const tableRow = (id: string) => localSheet("Mesas").find((r) => String(r[0]) === id);
const tableCell = (id: string, c: string) => tableRow(id)?.[header("Mesas").indexOf(c)];
const configCell = (key: string) => localSheet("Config").find((r) => r[0] === key)?.[1];

async function tableBase(id: string): Promise<Values> {
  const r = await settingsWriter.readForWrite();
  if (!r.ok) throw new Error("read");
  return tableValues(r.data.tables.find((t) => t.id === id)!);
}

async function configBase(): Promise<Values> {
  const r = await configRepo.readConfig();
  return configValues(r.ok ? r.data : []);
}

/** The next date (from tomorrow) that falls on that weekday. */
function nextWeekday(n: number) {
  let d = addDays(chaltenDate(new Date()), 1);
  while (weekday(d) !== n) d = addDays(d, 1);
  return d;
}

/** The times the widget offers on that date for 2 people, from the same reads it uses. */
async function widgetTimes(date: string) {
  const [schedules, snapshot, { config }] = await Promise.all([schedulesRepo.readSchedules(), bookingsRepo.readSnapshot(), getConfig(configRepo)]);
  if (!schedules.ok || !snapshot.ok) throw new Error("read");
  const day = queryAvailability(2, { schedules: schedules.data, config, now: new Date(), snapshot: snapshot.data }).days.find((d) => d.date === date);
  return day?.times.map((t) => t.time) ?? [];
}

beforeEach(() => resetLocal());

describe("settings editor · Horarios", () => {
  it("turning Saturday 20:00 off writes activo FALSE and the widget stops offering it", async () => {
    const saturday = nextWeekday(6);
    expect(await widgetTimes(saturday)).toContain("20:00");
    const r = await saveSchedule({ weekday: 6, time: "20:00" }, { activo: false }, { activo: true }, deps());
    expect(r).toEqual({ ok: true, data: { changed: ["activo"] } });
    expect(scheduleRow(6, "20:00")?.[2]).toBe(false);
    expect(await widgetTimes(saturday)).toEqual(["18:00", "19:00"]);
    // The booking service's uncached read under the lock sees it too (AD-3).
    const full = await bookingsRepo.readForWrite();
    expect(full.ok && full.data.schedules.find((s) => s.weekday === 6 && s.time === "20:00")?.active).toBe(false);
  });

  it("a repeated time isn't written: invalid_data on hora, duplicate", async () => {
    const before = localSheet("Horarios").length;
    const v = validNewSchedule({ dia_semana: "1", hora: "20:00", activo: true });
    expect(v.ok).toBe(true);
    const r = await addSchedule(v.ok ? v.data : {}, deps());
    expect(r).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["hora"], reason: "duplicate" } });
    expect(localSheet("Horarios").length).toBe(before);
  });

  it("adds a time (9:30 → 09:30) and deletes it; bookings aren't touched", async () => {
    const v = validNewSchedule({ dia_semana: "3", hora: "9:30", activo: true });
    expect(v.ok && v.data.hora).toBe("09:30");
    expect(await addSchedule(v.ok ? v.data : {}, deps())).toEqual({ ok: true, data: { weekday: 3, time: "09:30" } });
    expect(scheduleRow(3, "09:30")).toEqual([3, "09:30", true]);
    const bookings = localSheet("Reservas").length;
    expect(await deleteSchedule({ weekday: 3, time: "09:30" }, deps())).toEqual({ ok: true, data: { weekday: 3, time: "09:30" } });
    expect(scheduleRow(3, "09:30")).toBeUndefined();
    expect(localSheet("Reservas").length).toBe(bookings);
    expect(await deleteSchedule({ weekday: 3, time: "09:30" }, deps())).toEqual({ ok: false, error: "not_found" });
  });

  it("invalid times and days: invalid_data with the field", () => {
    expect(validNewSchedule({ dia_semana: "8", hora: "20:00", activo: true })).toMatchObject({ ok: false, detail: { fields: ["dia_semana"] } });
    expect(validNewSchedule({ dia_semana: "1", hora: "25:00", activo: true })).toMatchObject({ ok: false, detail: { fields: ["hora"] } });
  });

  it("a time typed in the sheet as a time-formatted cell (a fraction) is found by its identity", async () => {
    resetLocal({ Horarios: [["hora", "activo", "dia_semana"], [0.75, true, "2"]] });
    expect(await saveSchedule({ weekday: 2, time: "18:00" }, { activo: false }, { activo: true }, deps())).toMatchObject({ ok: true });
    expect(localSheet("Horarios")[1]).toEqual([0.75, false, "2"]);
  });

  it("a time typed twice: off writes every row, the panel counts it as on if any row is, delete removes both", async () => {
    resetLocal({ Horarios: [["dia_semana", "hora", "activo"], [6, "20:00", true], [6, "19:00", true], [6, "20:00:00", false]] });
    expect(await saveSchedule({ weekday: 6, time: "20:00" }, { activo: false }, { activo: true }, deps())).toEqual({ ok: true, data: { changed: ["activo"] } });
    expect(localSheet("Horarios").slice(1)).toEqual([[6, "20:00", false], [6, "19:00", true], [6, "20:00:00", false]]);
    expect(await widgetTimes(nextWeekday(6))).toEqual(["19:00"]);
    expect(await deleteSchedule({ weekday: 6, time: "20:00" }, deps())).toMatchObject({ ok: true });
    expect(localSheet("Horarios").slice(1)).toEqual([[6, "19:00", true]]);
  });

  it("a new time can't repeat one in a row the parser skips", async () => {
    resetLocal({ Horarios: [["dia_semana", "hora", "activo"], [2, "21:00", "quizás"]] });
    expect(await addSchedule({ dia_semana: "2", hora: "21:00", activo: true }, deps())).toMatchObject({ ok: false, detail: { reason: "duplicate" } });
    expect(localSheet("Horarios").length).toBe(2);
  });

  it("changed in the sheet meanwhile to what the person wanted: nothing written", async () => {
    const writer: SettingsWriter = { ...settingsWriter, updateSchedules: vi.fn(settingsWriter.updateSchedules) };
    await saveSchedule({ weekday: 1, time: "18:00" }, { activo: false }, { activo: true }, deps());
    const r = await saveSchedule({ weekday: 1, time: "18:00" }, { activo: false }, { activo: true }, deps({ writer }));
    expect(r).toEqual({ ok: true, data: { changed: [] } });
    expect(writer.updateSchedules).not.toHaveBeenCalled();
  });
});

describe("settings editor · Mesas", () => {
  it("min 4, max 2: invalid_data on max_personas; shared without photo: on foto (edit and new)", async () => {
    const base = await tableBase("2");
    expect(await saveTable("2", { ...base, min_personas: 4, max_personas: 2 }, base, deps())).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["max_personas"] } });
    expect(await saveTable("2", { ...base, compartida: true, foto: "" }, base, deps())).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["foto"] } });
    expect(validTableValues({ ...base, min_personas: 0 }, base)).toMatchObject({ ok: false, detail: { fields: ["min_personas"] } });
    const fresh = { id: "9", ...base };
    expect(validTableValues({ ...fresh, min_personas: 4, max_personas: 2 })).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["max_personas"] } });
    expect(validTableValues({ ...fresh, compartida: true, foto: "" })).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["foto"] } });
    expect(tableCell("2", "max_personas")).toBe(4);
  });

  it("edit: only changed cells are checked; a shared table whose sheet photo isn't a manifest key can still be turned off", async () => {
    const mesas = localSheet("Mesas").map((r) => [...r]);
    // Typed in the sheet: a long name and 150 seats (beyond the form's limits), shared with a photo the form doesn't offer.
    resetLocal({ Mesas: [...mesas, ["9", "x".repeat(60), 9, 2, 150, true, true, true, "foto-vieja"]] });
    const base = await tableBase("9");
    expect([base.nombre, base.max_personas, base.compartida, base.foto]).toEqual(["x".repeat(60), 150, true, "foto-vieja"]);
    // The screen shows an unknown photo as none.
    const shown = { ...base, foto: "" };
    const v = validTableValues({ ...shown, activo: false }, shown);
    expect(v.ok).toBe(true);
    expect(await saveTable("9", v.ok ? v.data : {}, shown, deps())).toEqual({ ok: true, data: { id: "9", changed: ["activo"] } });
    expect(tableRow("9")).toEqual(["9", "x".repeat(60), 9, 2, 150, true, true, false, "foto-vieja"]);
  });

  it("the rules apply to the resulting row too: a min above the sheet's max isn't written", async () => {
    const base = await tableBase("5");
    // Meanwhile someone lowers max_personas to 3 in the sheet; the form only raises the min to 4.
    tableRow("5")![header("Mesas").indexOf("max_personas")] = 3;
    const r = await saveTable("5", { ...base, min_personas: 4 }, base, deps());
    expect(r).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["max_personas"] } });
    expect(tableCell("5", "min_personas")).toBe(3);
  });

  it("concurrent edit: only the columns changed against base are written", async () => {
    const base = await tableBase("6");
    tableRow("6")![header("Mesas").indexOf("web")] = false;
    const r = await saveTable("6", { ...base, nombre: "=Ventana", max_personas: 4 }, base, deps());
    expect(r).toEqual({ ok: true, data: { id: "6", changed: ["nombre", "max_personas"] } });
    expect(tableRow("6")).toEqual(["6", "'=Ventana", 6, 3, 4, false, false, true, ""]);
    // The name reads back without the quote.
    expect((await tableBase("6")).nombre).toBe("=Ventana");
  });

  it("a shared table with a photo saves", async () => {
    const base = await tableBase("8");
    const v = validTableValues({ ...base, compartida: true, foto: "salon" }, base);
    expect(v.ok).toBe(true);
    expect(await saveTable("8", v.ok ? v.data : {}, base, deps())).toMatchObject({ ok: true });
    expect([tableCell("8", "compartida"), tableCell("8", "foto")]).toEqual([true, "salon"]);
  });

  it("creating table 7 again: invalid_data on id, duplicate; a new one goes last with its id", async () => {
    const v = validTableValues({ id: "7", nombre: "", min_personas: 2, max_personas: 2, activo: true, web: true, compartida: false, foto: "" });
    expect(v.ok).toBe(true);
    expect(await createTable(v.ok ? v.data : {}, deps())).toEqual({ ok: false, error: "invalid_data", detail: { fields: ["id"], reason: "duplicate" } });
    const n = validTableValues({ id: "Barra", nombre: "", min_personas: 1, max_personas: 2, activo: true, web: false, compartida: false, foto: "" });
    expect(await createTable(n.ok ? n.data : {}, deps())).toEqual({ ok: true, data: { id: "Barra" } });
    expect(tableRow("Barra")).toEqual(["Barra", "", 9, 1, 2, false, false, true, ""]);
  });

  it("an id taken by a row the parser skips is taken too", async () => {
    const mesas = localSheet("Mesas").map((r) => [...r]);
    resetLocal({ Mesas: [...mesas, ["10", "Rota", 10, 3, 2, false, true, true, ""]] });
    const v = validTableValues({ id: "10", nombre: "", min_personas: 2, max_personas: 2, activo: true, web: true, compartida: false, foto: "" });
    expect(await createTable(v.ok ? v.data : {}, deps())).toMatchObject({ ok: false, detail: { fields: ["id"] } });
  });

  it("ids with commas or symbols aren't valid", () => {
    for (const id of ["1,2", "=1", " ", "mesa-muy-larga-de-mas"]) expect(validTableValues({ id, nombre: "", min_personas: 2, max_personas: 2, activo: true, web: true, compartida: false, foto: "" }).ok, id).toBe(false);
  });

  it("orden ties typed by hand: renumbers 1…n with the move applied, writing only what changes", async () => {
    // Tables 1 and 2 both at orden 1, then 5 (orden 5): moving 5 up must put it before 2, not leave it in place.
    tableRow("2")![header("Mesas").indexOf("orden")] = 1;
    expect(await moveTable("5", "up", deps())).toEqual({ ok: true, data: { id: "5", moved: true } });
    expect(["1", "5", "2", "6", "7", "8"].map((id) => tableCell(id, "orden"))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("moves a table: swaps orden with its neighbour", async () => {
    expect(await moveTable("5", "up", deps())).toEqual({ ok: true, data: { id: "5", moved: true } });
    expect([tableCell("2", "orden"), tableCell("5", "orden")]).toEqual([5, 2]);
    expect(await moveTable("1", "up", deps())).toEqual({ ok: true, data: { id: "1", moved: false } });
  });

  it("a table that's gone: not_found", async () => {
    expect(await saveTable("99", { nombre: "x" }, { nombre: "" }, deps())).toEqual({ ok: false, error: "not_found" });
  });
});

describe("settings editor · Config", () => {
  it("tolerancia 20: its row gets 20 (created if missing); out of limits is invalid_data", async () => {
    const base = await configBase();
    const v = validConfigValues("bookings", { ...base, tolerancia_min: "20" }, { dishes: [] });
    expect(v.ok).toBe(true);
    expect(await saveConfig("bookings", v.ok ? v.data : {}, base, deps())).toEqual({ ok: true, data: { changed: ["tolerancia_min"] } });
    expect(configCell("tolerancia_min")).toBe(20);

    resetLocal({ Config: [["clave", "valor"], ["max_personas_reserva", 4]] });
    const b2 = await configBase();
    expect(b2.tolerancia_min).toBe(15);
    await saveConfig("bookings", { ...b2, tolerancia_min: 20 }, b2, deps());
    expect(localSheet("Config")).toEqual([["clave", "valor"], ["max_personas_reserva", 4], ["tolerancia_min", 20]]);
    expect((await getConfig(configRepo)).config.tolerancia_min).toBe(20);

    expect(validConfigValues("bookings", { ...base, tolerancia_min: 241 }, { dishes: [] })).toMatchObject({ ok: false, detail: { fields: ["tolerancia_min"] } });
    expect(validConfigValues("bookings", { ...base, max_personas_reserva: 0 }, { dishes: [] })).toMatchObject({ ok: false, detail: { fields: ["max_personas_reserva"] } });
  });

  it("contact: the same rules as buildConfig; WhatsApp stored as E.164 (no quote), Instagram as the user", async () => {
    const base = await configBase();
    expect(validConfigValues("contact", { ...base, whatsapp: "123456" }, { dishes: [] })).toMatchObject({ ok: false, detail: { fields: ["whatsapp"] } });
    expect(validConfigValues("contact", { ...base, mail_restaurante: "hola@" }, { dishes: [] })).toMatchObject({ ok: false, detail: { fields: ["mail_restaurante"] } });
    expect(validConfigValues("contact", { ...base, instagram: "no es usuario" }, { dishes: [] })).toMatchObject({ ok: false, detail: { fields: ["instagram"] } });
    const v = validConfigValues("contact", { ...base, whatsapp: "+54 9 2962 12-3456", instagram: "@elmuro", mail_restaurante: "hola@elmuro.com" }, { dishes: [] });
    expect(v.ok).toBe(true);
    expect(await saveConfig("contact", v.ok ? v.data : {}, base, deps())).toEqual({ ok: true, data: { changed: ["mail_restaurante", "whatsapp", "instagram"] } });
    expect([configCell("whatsapp"), configCell("instagram"), configCell("mail_restaurante")]).toEqual(["+5492962123456", "elmuro", "hola@elmuro.com"]);
    const c = (await getConfig(configRepo)).config;
    expect([c.whatsapp, c.instagram, c.mail_restaurante]).toEqual(["5492962123456", "https://instagram.com/elmuro", "hola@elmuro.com"]);
    // The same value typed another way isn't a change.
    const again = await configBase();
    expect(await saveConfig("contact", { ...again, whatsapp: "2962 15-123456", instagram: "https://instagram.com/elmuro" }, again, deps())).toEqual({ ok: true, data: { changed: [] } });
  });

  it("opening hours: localized, free text through safeCell and read back without the quote", async () => {
    const base = await configBase();
    const v = validConfigValues("hours", { ...base, horario_atencion_es: "-Todos los días", horario_atencion_en: "Every day", horario_atencion_fr: "" }, { dishes: [] });
    await saveConfig("hours", v.ok ? v.data : {}, base, deps());
    expect(configCell("horario_atencion_es")).toBe("'-Todos los días");
    expect((await getConfig(configRepo)).config.horario_atencion_es).toBe("-Todos los días");
  });

  it("languages (Idiomas de la web): normalised, Spanish always; an unknown code is invalid_data; German on → the site's config", async () => {
    const base = await configBase();
    expect(base.idiomas).toBe("es,en,fr");
    expect(validConfigValues("languages", { idiomas: "es,xx" }, { dishes: [] })).toMatchObject({ ok: false, detail: { fields: ["idiomas"] } });
    expect(validConfigValues("languages", { idiomas: "DE,en" }, { dishes: [] })).toEqual({ ok: true, data: { idiomas: "es,en,de" } });
    const r = await saveConfig("languages", { idiomas: "es,en,fr,de" }, base, deps());
    expect(r).toEqual({ ok: true, data: { changed: ["idiomas"] } });
    expect(configCell("idiomas")).toBe("es,en,fr,de");
    expect((await getConfig(configRepo)).config.idiomas).toEqual(["es", "en", "fr", "de"]);
    // French off.
    await saveConfig("languages", { idiomas: "es,en,de" }, await configBase(), deps());
    expect((await getConfig(configRepo)).config.idiomas).toEqual(["es", "en", "de"]);
  });

  it("signature dish: one of the menu's or none", async () => {
    const base = await configBase();
    expect(validConfigValues("featured", { plato_destacado: "inventado" }, { dishes: ["locro"] })).toMatchObject({ ok: false, detail: { fields: ["plato_destacado"] } });
    expect(validConfigValues("featured", { plato_destacado: "" }, { dishes: ["locro"] }).ok).toBe(true);
    await saveConfig("featured", { plato_destacado: "" }, base, deps());
    expect(configCell("plato_destacado")).toBe("");
  });

  it("panel_emails and carta_emails can't be written from here", async () => {
    const base = await configBase();
    expect("panel_emails" in base || "carta_emails" in base).toBe(false);
    const r = await saveConfig("bookings", { ...base, panel_emails: "yo@x.com" } as Values, base, deps());
    expect(r).toEqual({ ok: true, data: { changed: [] } });
    expect(configCell("panel_emails")).toBe("");
  });
});

describe("settings editor · lock", () => {
  it("uses the bookings lock: a booking writing → busy_retry and nothing written", async () => {
    const lock = memoryLock();
    await lock.acquire(lockKey("test", "reservas"), 10_000);
    const r = await saveSchedule({ weekday: 6, time: "20:00" }, { activo: false }, { activo: true }, deps({ lock, lockWaitMs: 30 }));
    expect(r).toEqual({ ok: false, error: "busy_retry" });
    expect(scheduleRow(6, "20:00")?.[2]).toBe(true);
  });

  it("the menu's lock doesn't block it; a bookings lock released in time makes it wait and then write", async () => {
    const lock = memoryLock();
    await lock.acquire(lockKey("test", "carta"), 10_000);
    expect(await saveSchedule({ weekday: 6, time: "20:00" }, { activo: false }, { activo: true }, deps({ lock }))).toMatchObject({ ok: true });
    const token = await lock.acquire(lockKey("test", "reservas"), 10_000);
    setTimeout(() => void lock.release(lockKey("test", "reservas"), token!), 30);
    expect(await saveSchedule({ weekday: 6, time: "20:00" }, { activo: true }, { activo: false }, deps({ lock, lockWaitMs: 1000 }))).toMatchObject({ ok: true });
    expect(scheduleRow(6, "20:00")?.[2]).toBe(true);
  });

  it("spreadsheet down: service_unavailable", async () => {
    const writer: SettingsWriter = { ...settingsWriter, readForWrite: async () => ({ ok: false, error: "service_unavailable" }) };
    expect(await saveConfig("bookings", {}, {}, deps({ writer }))).toEqual({ ok: false, error: "service_unavailable" });
  });
});
