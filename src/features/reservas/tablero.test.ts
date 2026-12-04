// Lo que muestra el panel (funciones puras): tablero y lista de Hoy, Semana y Avisos.
import { describe, expect, it } from "vitest";
import { armarAvisos, armarDia, armarSemana, conflictoDe, hayAvisos, nombreAccesible, type CeldaTablero } from "./tablero";
import { bloqueo, COMPARTIDA, CONFIG, HORARIOS, MESAS, reserva } from "./fixtures.test-utils";
import type { Snapshot } from "./tipos";

const HOY = "2026-11-27";
// 18:16 en El Chaltén.
const AHORA = new Date("2026-11-27T21:16:00Z");

const dia = (snapshot: Snapshot, ahora = AHORA) => armarDia({ fecha: HOY, horarios: HORARIOS, snapshot, config: CONFIG, ahora });
const celdas = (d: ReturnType<typeof dia>, mesa: string) => d.filas.find((f) => f.mesa.id === mesa)!.celdas;
const forma = (c: CeldaTablero[]) => c.map((x) => (x.tipo === "libre" ? `libre:${x.span}:${x.texto}` : `${x.tipo}:${x.span}:${x.items.map((i) => i.reserva.nombre).join("+")}`));

describe("tablero de Hoy", () => {
  it("una reserva es un td con colspan desde su hora hasta el final; antes, 'libre hasta las HH'", () => {
    const d = dia({ mesas: MESAS, bloqueos: [], reservas: [reserva({ fecha: HOY, hora: "19:00", mesaId: "5", nombre: "Müller", personas: 4 })] });
    expect(d.horas).toEqual(["18:00", "19:00", "20:00"]);
    expect(forma(celdas(d, "5"))).toEqual(["libre:1:libre hasta las 19", "reservas:2:Müller"]);
    expect(forma(celdas(d, "6"))).toEqual(["libre:3:libre"]);
    expect(d.filas.map((f) => f.mesa.id)).toEqual(["1", "2", "5", "6", "7", "8"]);
  });

  it("una reserva liberada llega hasta que se libera; después la mesa queda libre para la siguiente", () => {
    const garcia = reserva({ fecha: HOY, hora: "18:00", mesaId: "7", nombre: "García", llegoEn: "2026-11-27T21:05:00.000Z", liberadaEn: "2026-11-27T22:40:00.000Z" });
    const okafor = reserva({ fecha: HOY, hora: "20:00", mesaId: "7", nombre: "Okafor" });
    const d = dia({ mesas: MESAS, bloqueos: [], reservas: [garcia, okafor] }, new Date("2026-11-27T22:45:00Z"));
    expect(forma(celdas(d, "7"))).toEqual(["reservas:2:García", "reservas:1:Okafor"]);
    const item = (celdas(d, "7")[0] as { items: { estado: string; texto: string }[] }).items[0];
    expect(item).toMatchObject({ estado: "liberada", texto: "liberada 19:40" });
  });

  it("llegaron, pasó la tolerancia y el nombre accesible completo", () => {
    const dupont = reserva({ fecha: HOY, hora: "18:00", mesaId: "1", nombre: "Dupont" });
    const garcia = reserva({ fecha: HOY, hora: "18:00", mesaId: "7", nombre: "García", llegoEn: "2026-11-27T21:05:00.000Z" });
    const d = dia({ mesas: MESAS, bloqueos: [], reservas: [dupont, garcia] });
    const it1 = (celdas(d, "1")[0] as { items: Parameters<typeof nombreAccesible>[0][] }).items[0];
    expect(it1).toMatchObject({ estado: "tolerancia", texto: "pasó la tolerancia · 18:15", tolerancia: "18:15" });
    expect(nombreAccesible(it1, "Mesa 1")).toBe("Mesa 1, Dupont, 2 personas, 18:00, pasó la tolerancia a las 18:15");
    expect((celdas(d, "7")[0] as { items: { texto: string }[] }).items[0].texto).toBe("llegaron 18:05");
    // A las 18:10 todavía no pasó.
    const antes = dia({ mesas: MESAS, bloqueos: [], reservas: [dupont] }, new Date("2026-11-27T21:10:00Z"));
    expect((celdas(antes, "1")[0] as { items: { estado: string }[] }).items[0].estado).toBe("confirmada");
  });

  it("dos reservas sin forzar en la misma mesa: una celda con las dos, 'revisar mesa'", () => {
    const a = reserva({ fecha: HOY, hora: "18:00", mesaId: "8", nombre: "A" });
    const b = reserva({ fecha: HOY, hora: "20:00", mesaId: "8", nombre: "B" });
    const d = dia({ mesas: MESAS, bloqueos: [], reservas: [a, b] });
    expect(forma(celdas(d, "8"))).toEqual(["reservas:3:A+B"]);
    expect(conflictoDe(b, { mesas: MESAS, bloqueos: [], reservas: [a, b] })).toBe("la mesa 8 también la tiene A");
    expect(d.revisar).toHaveLength(2);
  });

  it("mesa inexistente o inactiva: fila 'Sin mesa · revisar' con la razón", () => {
    const inactiva = { ...MESAS[2], activo: false };
    const mesas = [...MESAS.filter((m) => m.id !== "5"), inactiva];
    const d = dia({ mesas, bloqueos: [], reservas: [reserva({ fecha: HOY, mesaId: "3", nombre: "Sosa" }), reserva({ fecha: HOY, mesaId: "5", nombre: "Ruiz" })] });
    expect(d.sinMesa.map((i) => [i.reserva.nombre, i.texto])).toEqual([
      ["Sosa", "revisar mesa: la mesa 3 no existe"],
      ["Ruiz", "revisar mesa: la mesa 5 está inactiva"],
    ]);
    expect(d.filas.some((f) => f.mesa.id === "5")).toBe(false);
  });

  it("compartida: una sola celda con 'N de M lugares' y un botón por reserva", () => {
    const d = dia({
      mesas: [...MESAS, COMPARTIDA],
      bloqueos: [],
      reservas: [reserva({ fecha: HOY, hora: "19:00", mesaId: "9", personas: 1, nombre: "Lucía", compartida: true }), reserva({ fecha: HOY, hora: "20:00", mesaId: "9", personas: 2, nombre: "Tom", compartida: true })],
    });
    expect(celdas(d, "9")).toMatchObject([{ tipo: "compartida", span: 3, ocupados: 3, max: 8 }]);
    expect(d.grupos.find((g) => g.hora === "19:00")!.items[0].mesa).toBe("mesa 9 · 3 de 8 lugares");
  });

  it("resumen y lista: reservas, personas, mesas libres por horario y 'Libres a las 19'", () => {
    const d = dia({
      mesas: MESAS,
      bloqueos: [],
      reservas: [
        reserva({ fecha: HOY, hora: "18:00", mesaId: "1", personas: 2 }),
        reserva({ fecha: HOY, hora: "20:00", mesaId: "8", personas: 2 }),
        reserva({ fecha: HOY, hora: "18:00", mesaId: "6", personas: 3, estado: "cancelada", nombre: "Pérez" }),
      ],
    });
    expect(d.resumen).toEqual({ reservas: 2, personas: 4, libres: [{ hora: "18:00", mesas: 4 }, { hora: "19:00", mesas: 4 }, { hora: "20:00", mesas: 4 }] });
    expect(d.grupos.find((g) => g.hora === "19:00")!.libres).toEqual(["mesa 2", "mesa 5", "mesa 6", "mesa 7"]);
    expect(d.bajas.map((i) => [i.reserva.nombre, i.texto])).toEqual([["Pérez", "cancelada"]]);
  });
});

describe("Semana", () => {
  it("abierto, cerrado con motivo, parcial con sus horas y no abre en la planilla", () => {
    const horarios = HORARIOS.filter((h) => h.diaSemana !== 2); // los martes no abre
    const snap: Snapshot = {
      mesas: MESAS,
      reservas: [reserva({ fecha: "2026-11-28", hora: "19:00" })],
      bloqueos: [bloqueo({ id: "C", desde: "2026-11-28", hasta: "2026-11-28", motivo: "Franco" }), bloqueo({ id: "H", desde: "2026-11-29", hasta: "2026-11-29", horaDesde: "18:00", horaHasta: "19:00" })],
    };
    const s = armarSemana(horarios, snap, { dias_reserva_max: 4 }, AHORA);
    expect(s.map((d) => [d.fecha, d.estado])).toEqual([
      ["2026-11-27", "abierto"],
      ["2026-11-28", "cerrado"],
      ["2026-11-29", "parcial"],
      ["2026-11-30", "abierto"],
      ["2026-12-01", "no_abre"],
    ]);
    expect(s[1]).toMatchObject({ motivo: "Franco", reservas: [{ hora: "19:00" }] });
    expect(s[2].horasCerradas).toEqual([{ id: "H", texto: "cerrado de 18 a 19", motivo: undefined }]);
  });
});

describe("Avisos", () => {
  it("secciones en orden; el punto de la barra solo con las cuatro primeras", () => {
    const snap = {
      mesas: MESAS,
      problemas: [{ hoja: "Mesas", fila: 9, error: "max_personas: obligatorio" }],
      bloqueos: [bloqueo({ desde: "2026-12-01", hasta: "2026-12-01" })],
      reservas: [
        reserva({ fecha: "2026-11-28", nombre: "Mail", avisoError: "confirmacion" }),
        reserva({ fecha: "2026-12-01", nombre: "Cerrada" }),
        reserva({ fecha: "2026-11-28", nombre: "Sin mesa", mesaId: "3" }),
        reserva({ fecha: "2026-11-29", nombre: "Nueva", creadoEn: "2026-11-27T20:00:00.000Z", mesaId: "7" }),
        reserva({ fecha: "2026-11-29", nombre: "Cancelada", estado: "cancelada", actualizadoEn: "2026-11-27T19:00:00.000Z", mesaId: "8" }),
      ],
    };
    const a = armarAvisos(snap, { tolerancia_min: 15, max_personas_reserva: 6 }, AHORA);
    expect(a.mails.map((r) => r.nombre)).toEqual(["Mail"]);
    expect(a.cerradas.map((r) => r.nombre)).toEqual(["Cerrada"]);
    expect(a.revisar.map((i) => i.reserva.nombre)).toEqual(["Sin mesa"]);
    expect(a.problemas.map((p) => p.texto)).toEqual(["Mesas, fila 9: max_personas: obligatorio", "Config: max_personas_reserva es 6 y la mesa web más grande es para 4"]);
    expect(a.nuevas.map((r) => r.nombre)).toEqual(["Nueva"]);
    expect(a.cancelaciones.map((r) => r.nombre)).toEqual(["Cancelada"]);
    expect(hayAvisos(a)).toBe(true);
    const vacio = armarAvisos({ mesas: MESAS, problemas: [], bloqueos: [], reservas: [reserva({ fecha: "2026-11-29", creadoEn: "2026-11-27T20:00:00.000Z" })] }, { tolerancia_min: 15, max_personas_reserva: 4 }, AHORA);
    expect(hayAvisos(vacio)).toBe(false);
  });
});
