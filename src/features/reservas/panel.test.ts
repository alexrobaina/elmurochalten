// Escrituras del panel (AD-3, AD-5, AD-19, AD-20) con el repo local en memoria, candado en memoria y un mailer
// de prueba. Casos de la matriz del spec "Panel del equipo de El Muro".
import { beforeEach, describe, expect, it } from "vitest";
import { reiniciarLocal, reservasRepo } from "@/adapters/local";
import { candadoMemoria } from "@/adapters/lock/memoria";
import { bloqueoACeldas, HOJAS, reservaACeldas } from "@/adapters/sheets/parsers";
import type { Mail, Mailer } from "@/features/avisos/puerto";
import { falla, ok } from "@/lib/resultado";
import type { DepsReservas } from "./candado";
import { lugaresLibres } from "./mesas";
import {
  abrirDia,
  anularBloqueo,
  cambiarEstado,
  cerrarDia,
  crearBloqueo,
  crearReservaPanel,
  liberarMesa,
  marcarLlegada,
  modificarReserva,
  resolverAviso,
  type EntradaPanel,
} from "./panel";
import type { ReservasRepo } from "./puerto";
import { bloqueo, MESAS, reserva } from "./fixtures.test-utils";
import type { Bloqueo, Reserva } from "./tipos";

// Viernes 27/11/2026, 18:16 en El Chaltén.
const AHORA = new Date("2026-11-27T21:16:00Z");
const HOY = "2026-11-27";

function mailer(fallar = false) {
  const enviados: Mail[] = [];
  const m: Mailer = {
    async enviar(mail) {
      enviados.push(mail);
      return fallar ? falla("mail_fallido") : ok(null);
    },
  };
  return { m, enviados };
}

function deps(p: Partial<DepsReservas> & { fallarMail?: boolean } = {}): DepsReservas & { enviados: Mail[] } {
  const { m, enviados } = mailer(p.fallarMail);
  return {
    repo: reservasRepo,
    candado: candadoMemoria(),
    mailer: m,
    entorno: "test",
    secreto: "s".repeat(40),
    base: "https://elmuro.test",
    urlFotoMail: () => undefined,
    ahora: () => AHORA,
    esperaCandadoMs: 100,
    enviados,
    ...p,
  };
}

const cargar = (reservas: Reserva[], bloqueos: Bloqueo[] = []) =>
  reiniciarLocal({
    Reservas: [[...HOJAS.Reservas], ...reservas.map((r) => HOJAS.Reservas.map((c) => reservaACeldas(r)[c]))],
    Bloqueos: [[...HOJAS.Bloqueos], ...bloqueos.map((b) => HOJAS.Bloqueos.map((c) => bloqueoACeldas(b)[c]))],
  });

async function leer() {
  const r = await reservasRepo.leerParaEscribir();
  if (!r.ok) throw new Error("sin repo");
  return r.data;
}
const fila = async (id: string) => (await leer()).reservas.find((r) => r.id === id) as Reserva;

let n = 0;
const clave = () => `01JDQ8Z6V3X9K2M4N5P6Q7${String(++n).padStart(4, "0")}`.slice(0, 26);
const entrada = (e: Partial<EntradaPanel> = {}): EntradaPanel => ({
  clave: clave(),
  fecha: HOY,
  hora: "19:00",
  personas: 2,
  nombre: "Smith",
  telefono: "+447700900123",
  email: "smith@example.com",
  idioma: "en",
  ...e,
});

beforeEach(() => reiniciarLocal());

describe("Llegaron y Mesa liberada", () => {
  it("Llegaron escribe llego_en y después Mesa liberada escribe liberada_en: la mesa queda libre desde ese instante", async () => {
    const r = reserva({ fecha: HOY, hora: "18:00", mesaId: "7", nombre: "García" });
    cargar([r]);
    const d = deps();
    const llegada = await marcarLlegada(r.id, {}, d);
    expect(llegada).toMatchObject({ ok: true, data: { reserva: { llegoEn: AHORA.toISOString() } } });
    expect((await fila(r.id)).llegoEn).toBe(AHORA.toISOString());

    const despues = new Date("2026-11-27T22:40:00Z"); // 19:40
    const lib = await liberarMesa(r.id, {}, deps({ ahora: () => despues }));
    expect(lib.ok).toBe(true);
    const f = await fila(r.id);
    expect(f.liberadaEn).toBe(despues.toISOString());
    const mesa7 = MESAS.find((m) => m.id === "7")!;
    expect(lugaresLibres(mesa7, HOY, "20:00", [f])).toBe(2);
    expect(lugaresLibres(mesa7, HOY, "19:00", [f])).toBe(0);
    expect(d.enviados).toHaveLength(0);
  });

  it("liberar sin llego_en: rechazado", async () => {
    const r = reserva({ fecha: HOY, hora: "18:00" });
    cargar([r]);
    expect(await liberarMesa(r.id, {}, deps())).toEqual({ ok: false, error: "sin_llegada" });
    expect((await fila(r.id)).liberadaEn).toBeUndefined();
  });

  it("Deshacer llegaron vacía llego_en y liberada_en; Volver a ocupar la mesa vacía solo liberada_en", async () => {
    const r = reserva({ fecha: HOY, hora: "18:00", llegoEn: "2026-11-27T21:05:00.000Z", liberadaEn: "2026-11-27T22:40:00.000Z" });
    cargar([r]);
    await liberarMesa(r.id, { deshacer: true }, deps());
    expect(await fila(r.id)).toMatchObject({ llegoEn: "2026-11-27T21:05:00.000Z", liberadaEn: undefined });
    await marcarLlegada(r.id, { deshacer: true }, deps());
    expect(await fila(r.id)).toMatchObject({ llegoEn: undefined, liberadaEn: undefined });
  });

  it("volver a ocupar una mesa que tomó otra reserva la deja en conflicto", async () => {
    const r = reserva({ fecha: HOY, hora: "18:00", mesaId: "7", llegoEn: "2026-11-27T21:05:00.000Z", liberadaEn: "2026-11-27T22:40:00.000Z" });
    const otra = reserva({ fecha: HOY, hora: "20:00", mesaId: "7", nombre: "Okafor" });
    cargar([r, otra]);
    expect(await liberarMesa(r.id, { deshacer: true }, deps())).toMatchObject({ ok: true, data: { conflicto: true } });
  });

  it("solo en reservas confirmadas de hoy o de ayer", async () => {
    const manana = reserva({ fecha: "2026-11-28" });
    const ayer = reserva({ fecha: "2026-11-26", hora: "20:00" });
    const cancelada = reserva({ fecha: HOY, estado: "cancelada" });
    cargar([manana, ayer, cancelada]);
    expect(await marcarLlegada(manana.id, {}, deps())).toEqual({ ok: false, error: "fuera_de_servicio" });
    expect((await marcarLlegada(ayer.id, {}, deps())).ok).toBe(true);
    expect(await marcarLlegada(cancelada.id, {}, deps())).toEqual({ ok: false, error: "transicion_invalida" });
    expect(await cambiarEstado(manana.id, "no_vino", {}, deps())).toEqual({ ok: false, error: "fuera_de_servicio" });
  });
});

describe("No vino y Sí vino", () => {
  it("no_vino libera la mesa; Sí vino revalida la misma mesa si sigue libre", async () => {
    const r = reserva({ fecha: HOY, hora: "18:00", mesaId: "1", nombre: "Dupont" });
    cargar([r]);
    const d = deps();
    expect((await cambiarEstado(r.id, "no_vino", {}, d)).ok).toBe(true);
    const f = await fila(r.id);
    expect(f.estado).toBe("no_vino");
    expect(lugaresLibres(MESAS.find((m) => m.id === "1")!, HOY, "19:00", [f])).toBe(2);
    expect(await cambiarEstado(r.id, "confirmada", {}, d)).toMatchObject({ ok: true, data: { reserva: { estado: "confirmada", mesaId: "1" }, mesaCambio: false } });
    expect(d.enviados).toHaveLength(0);
  });

  it("Sí vino con la mesa tomada por otra: asigna otra (canal panel)", async () => {
    const r = reserva({ fecha: HOY, hora: "18:00", mesaId: "1", estado: "no_vino" });
    cargar([r, reserva({ fecha: HOY, hora: "20:00", mesaId: "1", nombre: "Otra" })]);
    expect(await cambiarEstado(r.id, "confirmada", {}, deps())).toMatchObject({ ok: true, data: { reserva: { mesaId: "7" }, mesaCambio: true } });
  });

  it("Sí vino sin ninguna mesa: sin_cupo con la mesa original, para 'No pudimos deshacer: la mesa 1 ya está ocupada'", async () => {
    const r = reserva({ fecha: HOY, hora: "18:00", mesaId: "1", estado: "no_vino" });
    const ocupan = ["1", "7", "8"].map((m) => reserva({ fecha: HOY, hora: "19:00", mesaId: m, nombre: `M${m}` }));
    cargar([r, ...ocupan]);
    expect(await cambiarEstado(r.id, "confirmada", {}, deps())).toEqual({ ok: false, error: "sin_cupo", detalle: { personas: 2, hora: "18:00", mesa: "1" } });
    expect((await fila(r.id)).estado).toBe("no_vino");
    // Eligiendo otra mesa y forzando, vuelve.
    expect(await cambiarEstado(r.id, "confirmada", { mesaIds: ["2"], forzar: true }, deps())).toMatchObject({ ok: true, data: { reserva: { mesaId: "2", forzada: true } } });
  });

  it("Restaurar una cancelada no manda mail; cancelar desde el panel avisa cancelacion", async () => {
    const r = reserva({ fecha: "2026-11-28", hora: "20:00", idioma: "es", email: "x@example.com" });
    cargar([r]);
    const d = deps();
    expect(await cambiarEstado(r.id, "cancelada", {}, d)).toMatchObject({ ok: true, data: { mailEnviado: true } });
    expect(d.enviados.map((m) => m.asunto)).toEqual(["Cancelamos tu reserva en El Muro"]);
    expect(await cambiarEstado(r.id, "confirmada", {}, d)).toMatchObject({ ok: true, data: { mailEnviado: null } });
    expect(d.enviados).toHaveLength(1);
  });

  it("cancelar una reserva que ya pasó: se cancela, pero sin mail de cancelación", async () => {
    const pasada = reserva({ fecha: HOY, hora: "18:00", idioma: "es" }); // son las 18:16
    const ayer = reserva({ fecha: "2026-11-26", hora: "20:00", mesaId: "7" });
    cargar([pasada, ayer]);
    const d = deps();
    expect(await cambiarEstado(pasada.id, "cancelada", {}, d)).toMatchObject({ ok: true, data: { reserva: { estado: "cancelada" }, mailEnviado: null } });
    expect(await cambiarEstado(ayer.id, "cancelada", {}, d)).toMatchObject({ ok: true, data: { mailEnviado: null } });
    expect(d.enviados).toHaveLength(0);
    expect((await fila(pasada.id)).estado).toBe("cancelada");
  });

  it("Sí vino de un grupo en mesas juntas (7,8): conserva las dos mesas si siguen libres", async () => {
    const r = reserva({ fecha: HOY, hora: "19:00", personas: 4, mesaId: "7,8", forzada: true, estado: "no_vino" });
    cargar([r]);
    expect(await cambiarEstado(r.id, "confirmada", {}, deps())).toMatchObject({ ok: true, data: { reserva: { mesaId: "7,8", forzada: true, estado: "confirmada" }, mesaCambio: false } });
  });

  it("Sí vino en mesas juntas con una ocupada por otra reserva: no las fuerza solo", async () => {
    const r = reserva({ fecha: HOY, hora: "19:00", personas: 4, mesaId: "7,8", forzada: true, estado: "no_vino" });
    cargar([r, reserva({ fecha: HOY, hora: "20:00", mesaId: "8", nombre: "Camille" }), reserva({ fecha: HOY, hora: "19:00", mesaId: "2", personas: 4 }), reserva({ fecha: HOY, hora: "19:00", mesaId: "5", personas: 4 })]);
    expect(await cambiarEstado(r.id, "confirmada", {}, deps())).toMatchObject({ ok: false, error: "sin_cupo" });
  });

  it("transiciones inválidas", async () => {
    const r = reserva({ fecha: HOY, estado: "cancelada" });
    cargar([r]);
    expect(await cambiarEstado(r.id, "no_vino", {}, deps())).toEqual({ ok: false, error: "transicion_invalida" });
    expect(await cambiarEstado("NOEXISTE", "cancelada", {}, deps())).toEqual({ ok: false, error: "no_encontrada" });
  });
});

describe("Nueva", () => {
  it("propone la mesa con asignarMesa (canal panel), sin anticipación, y siempre manda el mail de confirmación", async () => {
    const d = deps();
    const r = await crearReservaPanel(entrada({ personas: 4, hora: "18:00" }), d);
    expect(r).toMatchObject({ ok: true, data: { nueva: true, mailEnviado: true, reserva: { mesaId: "2", origen: "panel", forzada: false } } });
    expect(d.enviados[0].asunto).toBe("Your table at El Muro: Friday 27 November, 18:00");
  });

  it("6 personas a las 19 sin mesa: no hay; con las mesas 7 y 8 y Forzar se guarda forzada y mesa_id 7,8", async () => {
    expect(await crearReservaPanel(entrada({ personas: 6 }), deps())).toEqual({ ok: false, error: "grupo_grande", detalle: { personas: 6, hora: "19:00" } });
    expect(await crearReservaPanel(entrada({ personas: 6, mesaIds: ["7", "8"] }), deps())).toMatchObject({ ok: false, error: "mesa_ocupada", detalle: { motivo: "varias" } });
    const r = await crearReservaPanel(entrada({ personas: 6, mesaIds: ["7", "8"], forzar: true }), deps());
    expect(r).toMatchObject({ ok: true, data: { reserva: { mesaId: "7,8", forzada: true } } });
    const f = await fila((r as { data: { reserva: Reserva } }).data.reserva.id);
    expect(f).toMatchObject({ mesaId: "7,8", forzada: true });
  });

  it("sin cupo para 2: sin_cupo; una mesa elegida ocupada: mesa_ocupada salvo forzar", async () => {
    cargar(["1", "7", "8"].map((m) => reserva({ fecha: HOY, hora: "18:00", mesaId: m })));
    expect(await crearReservaPanel(entrada(), deps())).toMatchObject({ ok: false, error: "sin_cupo" });
    expect(await crearReservaPanel(entrada({ mesaIds: ["8"] }), deps())).toEqual({ ok: false, error: "mesa_ocupada", detalle: { mesa: "8", hora: "19:00", personas: 2, motivo: "ocupada" } });
    expect(await crearReservaPanel(entrada({ mesaIds: ["8"], forzar: true }), deps())).toMatchObject({ ok: true, data: { reserva: { mesaId: "8", forzada: true } } });
  });

  it("doble toque: la misma clave dos veces es una sola reserva y un solo mail", async () => {
    const d = deps();
    const e = entrada();
    const [a, b] = await Promise.all([crearReservaPanel(e, d), crearReservaPanel(e, d)]);
    expect(a.ok && b.ok).toBe(true);
    expect((await leer()).reservas).toHaveLength(1);
    expect(d.enviados).toHaveLength(1);
  });

  it("día cerrado: dia_cerrado, sin opción de forzar", async () => {
    cargar([], [bloqueo({ desde: "2026-12-01", hasta: "2026-12-01" })]);
    expect(await crearReservaPanel(entrada({ fecha: "2026-12-01" }), deps())).toEqual({ ok: false, error: "dia_cerrado" });
    expect(await crearReservaPanel(entrada({ fecha: "2026-12-01", mesaIds: ["1"], forzar: true }), deps())).toEqual({ ok: false, error: "dia_cerrado" });
  });

  it("fecha pasada u hora que no está en Horarios: datos_invalidos", async () => {
    expect(await crearReservaPanel(entrada({ fecha: "2026-11-26" }), deps())).toEqual({ ok: false, error: "datos_invalidos", detalle: { campos: ["fecha"] } });
    expect(await crearReservaPanel(entrada({ hora: "13:00" }), deps())).toEqual({ ok: false, error: "datos_invalidos", detalle: { campos: ["hora"] } });
  });

  it("mail que falla: la reserva queda y se escribe aviso_error", async () => {
    const r = await crearReservaPanel(entrada(), deps({ fallarMail: true }));
    expect(r).toMatchObject({ ok: true, data: { mailEnviado: false } });
    expect((await leer()).reservas[0].avisoError).toBe("confirmacion");
  });
});

describe("Editar y Cambiar mesa", () => {
  it("Okafor de 3 a 4 en la mesa 6 (para 3) con la mesa 2 ocupada: pasa a la mesa 5 y avisa modificacion", async () => {
    const okafor = reserva({ fecha: "2026-11-28", hora: "19:00", personas: 3, mesaId: "6", nombre: "Okafor", idioma: "en" });
    cargar([okafor, reserva({ fecha: "2026-11-28", hora: "19:00", personas: 4, mesaId: "2", nombre: "Lee" })]);
    const d = deps();
    const r = await modificarReserva(okafor.id, { personas: 4 }, d);
    expect(r).toMatchObject({ ok: true, data: { reserva: { mesaId: "5", personas: 4 }, mesaAnterior: "6", mesaCambio: true, mailEnviado: true } });
    expect(d.enviados[0].asunto).toBe("Your El Muro booking has changed: Saturday 28 November, 19:00");
    expect(await fila(okafor.id)).toMatchObject({ mesaId: "5", personas: 4 });
  });

  it("sin ninguna mesa para 4: sin_cupo y nada cambia", async () => {
    const okafor = reserva({ fecha: "2026-11-28", hora: "19:00", personas: 3, mesaId: "6" });
    cargar([okafor, reserva({ fecha: "2026-11-28", mesaId: "2", personas: 4 }), reserva({ fecha: "2026-11-28", mesaId: "5", personas: 4 })]);
    expect(await modificarReserva(okafor.id, { personas: 4 }, deps())).toEqual({ ok: false, error: "sin_cupo", detalle: { personas: 4, hora: "19:00", mesa: "6" } });
    expect((await fila(okafor.id)).personas).toBe(3);
  });

  it("editar solo la hora conserva la mesa (la reserva no se cuenta a sí misma) y avisa modificacion", async () => {
    const r = reserva({ fecha: "2026-11-28", hora: "19:00", personas: 3, mesaId: "6" });
    cargar([r]);
    const d = deps();
    expect(await modificarReserva(r.id, { hora: "20:00" }, d)).toMatchObject({ ok: true, data: { reserva: { mesaId: "6", hora: "20:00" }, mesaCambio: false, mailEnviado: true } });
    expect(d.enviados).toHaveLength(1);
  });

  it("editar solo el nombre o la nota no avisa ni revalida", async () => {
    const r = reserva({ fecha: "2026-11-28", nota: "ventana" });
    cargar([r]);
    const d = deps();
    expect(await modificarReserva(r.id, { nombre: "=Dupont", nota: "" }, d)).toMatchObject({ ok: true, data: { mailEnviado: null } });
    expect(await fila(r.id)).toMatchObject({ nombre: "=Dupont", nota: undefined });
    expect(d.enviados).toHaveLength(0);
  });

  it("cambiar el día vacía llego_en, liberada_en y recordatorio_enviado", async () => {
    const r = reserva({ fecha: HOY, hora: "18:00", llegoEn: "2026-11-27T21:05:00.000Z", liberadaEn: "2026-11-27T22:00:00.000Z", recordatorioEnviado: "2026-11-26T13:00:00.000Z" });
    cargar([r]);
    await modificarReserva(r.id, { fecha: "2026-11-29" }, deps());
    expect(await fila(r.id)).toMatchObject({ fecha: "2026-11-29", llegoEn: undefined, liberadaEn: undefined, recordatorioEnviado: undefined });
  });

  it("editar hacia un día u horario cerrado: dia_cerrado", async () => {
    const r = reserva({ fecha: "2026-11-28" });
    cargar([r], [bloqueo({ desde: "2026-11-29", hasta: "2026-11-29", horaDesde: "20:00", horaHasta: "21:00" })]);
    expect(await modificarReserva(r.id, { fecha: "2026-11-29", hora: "20:00" }, deps())).toEqual({ ok: false, error: "dia_cerrado" });
  });

  it("Cambiar mesa: valida con lugaresLibres; ocupada → mesa_ocupada; con forzar queda forzada; sin mail", async () => {
    const r = reserva({ fecha: HOY, hora: "19:00", mesaId: "1" });
    cargar([r, reserva({ fecha: HOY, hora: "19:00", mesaId: "8", nombre: "Camille" })]);
    const d = deps();
    expect(await modificarReserva(r.id, { mesaIds: ["8"] }, d)).toEqual({ ok: false, error: "mesa_ocupada", detalle: { mesa: "8", hora: "19:00", personas: 2, motivo: "ocupada" } });
    expect(await modificarReserva(r.id, { mesaIds: ["7"] }, d)).toMatchObject({ ok: true, data: { reserva: { mesaId: "7", forzada: false }, mesaCambio: true, mailEnviado: null } });
    expect(await modificarReserva(r.id, { mesaIds: ["8"], forzar: true }, d)).toMatchObject({ ok: true, data: { reserva: { mesaId: "8", forzada: true } } });
    expect(d.enviados).toHaveLength(0);
  });

  it("una reserva de un día que ya pasó no se edita ni manda mail", async () => {
    const r = reserva({ fecha: "2026-11-26", hora: "20:00" });
    cargar([r]);
    const d = deps();
    expect(await modificarReserva(r.id, { personas: 3 }, d)).toEqual({ ok: false, error: "fuera_de_servicio" });
    expect((await fila(r.id)).personas).toBe(2);
    expect(d.enviados).toHaveLength(0);
  });

  it("editar la hora de un grupo en mesas juntas (7,8) las conserva, forzada", async () => {
    const r = reserva({ fecha: "2026-11-28", hora: "19:00", personas: 6, mesaId: "7,8", forzada: true });
    cargar([r]);
    expect(await modificarReserva(r.id, { hora: "20:00", personas: 5 }, deps())).toMatchObject({ ok: true, data: { reserva: { mesaId: "7,8", forzada: true, hora: "20:00", personas: 5 }, mesaCambio: false } });
  });

  it("Editar y Cambiar mesa solo en confirmada", async () => {
    const r = reserva({ fecha: HOY, estado: "no_vino" });
    cargar([r]);
    expect(await modificarReserva(r.id, { mesaIds: ["7"] }, deps())).toEqual({ ok: false, error: "transicion_invalida" });
  });
});

describe("Días cerrados y bloqueos", () => {
  it("cerrar un día con 2 confirmadas: crea el bloqueo y devuelve las reservas afectadas; es idempotente", async () => {
    cargar([reserva({ fecha: "2026-12-01", hora: "19:00" }), reserva({ fecha: "2026-12-01", hora: "20:00", mesaId: "7" })]);
    const a = await cerrarDia("2026-12-01", "Franco", "virginia@elmuro.test", deps());
    expect(a).toMatchObject({ ok: true, data: { bloqueos: [{ desde: "2026-12-01", hasta: "2026-12-01", motivo: "Franco", estado: "activo", creadoPor: "virginia@elmuro.test" }] } });
    expect(a.ok && a.data.afectadas).toHaveLength(2);
    const b = await cerrarDia("2026-12-01", undefined, "x", deps());
    expect(b.ok && b.data.bloqueos).toEqual([]);
    expect((await leer()).bloqueos).toHaveLength(1);
    // Las reservas no se cancelan solas.
    expect((await leer()).reservas.every((r) => r.estado === "confirmada")).toBe(true);
  });

  it("abrir un día dentro de un rango: anula el bloqueo y crea 1–2 y 4–5 en la misma operación", async () => {
    const rango = bloqueo({ id: "B-RANGO", desde: "2026-12-01", hasta: "2026-12-05", motivo: "Vacaciones" });
    const horas = bloqueo({ id: "B-HORAS", desde: "2026-12-03", hasta: "2026-12-03", horaDesde: "18:00", horaHasta: "19:00" });
    cargar([], [rango, horas]);
    const r = await abrirDia("2026-12-03", "x", deps());
    expect(r).toMatchObject({ ok: true, data: { anulados: ["B-RANGO"] } });
    const activos = (await leer()).bloqueos.filter((b) => b.estado === "activo").map((b) => [b.desde, b.hasta, b.horaDesde ?? "", b.motivo ?? ""]);
    expect(activos).toEqual([
      ["2026-12-03", "2026-12-03", "18:00", ""],
      ["2026-12-01", "2026-12-02", "", "Vacaciones"],
      ["2026-12-04", "2026-12-05", "", "Vacaciones"],
    ]);
  });

  it("abrir un día en el borde del rango crea un solo tramo; abrir uno abierto no hace nada", async () => {
    cargar([], [bloqueo({ id: "B1", desde: "2026-12-01", hasta: "2026-12-02" })]);
    expect(await abrirDia("2026-12-01", "x", deps())).toMatchObject({ ok: true, data: { anulados: ["B1"], bloqueos: [{ desde: "2026-12-02", hasta: "2026-12-02" }] } });
    expect(await abrirDia("2026-12-01", "x", deps())).toMatchObject({ ok: true, data: { anulados: [], bloqueos: [] } });
  });

  it("abrir día usa una sola escritura (escribirBloqueos) y la cuenta en el presupuesto: sin tiempo, no escribe nada", async () => {
    cargar([], [bloqueo({ id: "B1", desde: "2026-12-01", hasta: "2026-12-05" })]);
    let t = 0;
    const llamadas: unknown[] = [];
    const lento: ReservasRepo = {
      ...reservasRepo,
      async leerParaEscribir() {
        t += 4000; // la lectura tardó 4 s: relectura + escritura ya no entran en el candado de 10 s
        return reservasRepo.leerParaEscribir();
      },
      async escribirBloqueos(c) {
        llamadas.push(c);
        return reservasRepo.escribirBloqueos(c);
      },
    };
    expect(await abrirDia("2026-12-03", "x", deps({ repo: lento, ms: () => t }))).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(llamadas).toHaveLength(0);
    t = 0;
    const rapido = { ...lento, async leerParaEscribir() { return reservasRepo.leerParaEscribir(); } };
    expect((await abrirDia("2026-12-03", "x", deps({ repo: rapido, ms: () => t }))).ok).toBe(true);
    expect(llamadas).toHaveLength(1);
  });

  it("cerrar unas horas y abrirlas (anularBloqueo)", async () => {
    const r = await crearBloqueo({ desde: "2026-12-02", hasta: "2026-12-02", horaDesde: "18:00", horaHasta: "19:00", motivo: "Evento" }, "x", deps());
    expect(r.ok).toBe(true);
    const id = r.ok ? r.data.bloqueos[0].id : "";
    expect(await anularBloqueo(id, deps())).toMatchObject({ ok: true, data: { anulados: [id] } });
    expect((await leer()).bloqueos[0].estado).toBe("anulado");
    expect(await crearBloqueo({ desde: "2026-12-02", hasta: "2026-12-01" }, "x", deps())).toMatchObject({ ok: false, error: "datos_invalidos" });
    expect(await crearBloqueo({ desde: "2026-12-02", hasta: "2026-12-02", horaDesde: "19:00", horaHasta: "18:00" }, "x", deps())).toMatchObject({ ok: false, error: "datos_invalidos" });
  });
});

describe("planilla caída, candado ocupado y avisos", () => {
  it("planilla caída: servicio_no_disponible y nada se marca", async () => {
    const r = reserva({ fecha: HOY, hora: "18:00" });
    cargar([r]);
    const caido: ReservasRepo = { ...reservasRepo, actualizarReserva: async () => falla("servicio_no_disponible") };
    expect(await marcarLlegada(r.id, {}, deps({ repo: caido }))).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect((await fila(r.id)).llegoEn).toBeUndefined();
    const sinLectura: ReservasRepo = { ...reservasRepo, leerParaEscribir: async () => falla("servicio_no_disponible") };
    expect(await cerrarDia("2026-12-01", undefined, "x", deps({ repo: sinLectura }))).toEqual({ ok: false, error: "servicio_no_disponible" });
  });

  it("candado ocupado: ocupado_reintentar", async () => {
    const r = reserva({ fecha: HOY, hora: "18:00" });
    cargar([r]);
    const candado = candadoMemoria();
    await candado.tomar("lock:test:reservas", 10_000);
    expect(await marcarLlegada(r.id, {}, deps({ candado, esperaCandadoMs: 50 }))).toEqual({ ok: false, error: "ocupado_reintentar" });
  });

  it("Ya le avisé vacía aviso_error", async () => {
    const r = reserva({ fecha: HOY, avisoError: "confirmacion" });
    cargar([r]);
    expect((await resolverAviso(r.id, deps())).ok).toBe(true);
    expect((await fila(r.id)).avisoError).toBeUndefined();
  });

  it("solo escribe las celdas que cambian (AD-14)", async () => {
    const r = reserva({ fecha: HOY, hora: "18:00" });
    cargar([r]);
    const cambios: unknown[] = [];
    const espia: ReservasRepo = { ...reservasRepo, actualizarReserva: async (id, c) => (cambios.push(c), reservasRepo.actualizarReserva(id, c)) };
    await marcarLlegada(r.id, {}, deps({ repo: espia }));
    expect(cambios).toEqual([{ llegoEn: AHORA.toISOString(), actualizadoEn: AHORA.toISOString() }]);
  });
});
