// Cupo por inventario de mesas (AD-4) y ventana del widget (AD-15), con los datos de lanzamiento:
// mesas 1, 7 y 8 para 2; 6 para 3; 5 para 3 o 4; 2 para 4. Horarios 18, 19 y 20. Sin compartidas.
import { describe, expect, it } from "vitest";
import { asignarMesa, bloqueoCubre, consultarVentana, libreHasta, lugaresLibres, ocupa, ventanaPorPersonas } from "./tables";
import { COMPARTIDA, CONFIG, HORARIOS, MESAS, bloqueo, reserva } from "./fixtures.test-utils";
import type { Snapshot } from "./types";

const F = "2026-11-27"; // viernes
const snap = (s: Partial<Snapshot> = {}): Snapshot => ({ mesas: MESAS, reservas: [], bloqueos: [], ...s });
const mesa = (id: string) => MESAS.find((m) => m.id === id)!;
const asignada = (r: ReturnType<typeof asignarMesa>) => (r.ok ? r.data.id : r.error);

describe("ocupa", () => {
  it("una confirmada ocupa su mesa toda la fecha, también antes de su hora", () => {
    const r = reserva({ hora: "20:00" });
    expect(ocupa(r, F, "18:00")).toBe(true);
    expect(ocupa(r, F, "20:00")).toBe(true);
    expect(ocupa(r, "2026-11-28", "20:00")).toBe(false);
  });
  it("cancelada y no_vino nunca ocupan", () => {
    expect(ocupa(reserva({ estado: "cancelada" }), F, "20:00")).toBe(false);
    expect(ocupa(reserva({ estado: "no_vino" }), F, "20:00")).toBe(false);
  });
  it("con liberada_en, deja de ocupar desde ese instante", () => {
    // 18:40 de El Chaltén = 21:40 UTC
    const r = reserva({ hora: "18:00", llegoEn: "2026-11-27T21:05:00Z", liberadaEn: "2026-11-27T21:40:00Z" });
    expect(ocupa(r, F, "18:00")).toBe(true);
    expect(ocupa(r, F, "19:00")).toBe(false);
  });
});

describe("lugaresLibres y libreHasta", () => {
  it("mesa propia: todo o nada", () => {
    expect(lugaresLibres(mesa("5"), F, "19:00", [])).toBe(4);
    expect(lugaresLibres(mesa("5"), F, "19:00", [reserva({ mesaId: "5", personas: 3 })])).toBe(0);
  });
  it("compartida: lo que queda; liberar devuelve solo los lugares de esa reserva", () => {
    const a = reserva({ mesaId: "9", personas: 3, compartida: true });
    const b = reserva({ mesaId: "9", personas: 2, compartida: true, hora: "18:00", liberadaEn: "2026-11-27T21:30:00Z" });
    expect(lugaresLibres(COMPARTIDA, F, "18:00", [a, b])).toBe(3);
    expect(lugaresLibres(COMPARTIDA, F, "19:00", [a, b])).toBe(5);
  });
  it("varias mesas en mesa_id (forzada desde el panel) ocupan todas", () => {
    const r = reserva({ mesaId: "7, 8", personas: 4, forzada: true });
    expect(lugaresLibres(mesa("7"), F, "19:00", [r])).toBe(0);
    expect(lugaresLibres(mesa("8"), F, "19:00", [r])).toBe(0);
  });
  it("libre hasta la hora de la primera reserva sin liberar", () => {
    expect(libreHasta(mesa("1"), F, [])).toBeNull();
    expect(libreHasta(mesa("1"), F, [reserva({ hora: "20:00" }), reserva({ hora: "19:00", estado: "cancelada" })])).toBe("20:00");
  });
});

describe("asignarMesa", () => {
  it("pareja con mesa propia libre: la mesa 1", () => {
    expect(asignada(asignarMesa(2, F, "20:00", "web", snap()))).toBe("1");
  });
  it("la mesa 1 ya reservada a las 20: a las 18 va la 7 (la reserva ocupa la fecha entera)", () => {
    expect(asignada(asignarMesa(2, F, "18:00", "web", snap({ reservas: [reserva({ hora: "20:00", mesaId: "1" })] })))).toBe("7");
  });
  it("3 personas: primero la 6 (justa), después la 5", () => {
    expect(asignada(asignarMesa(3, F, "19:00", "web", snap()))).toBe("6");
    expect(asignada(asignarMesa(3, F, "19:00", "web", snap({ reservas: [reserva({ mesaId: "6", personas: 3 })] })))).toBe("5");
  });
  it("4 personas: la 2 (justa) antes que la 5", () => {
    expect(asignada(asignarMesa(4, F, "19:00", "web", snap()))).toBe("2");
  });
  it("día lleno para 2: sin_cupo", () => {
    const reservas = ["1", "7", "8"].map((mesaId) => reserva({ mesaId }));
    expect(asignada(asignarMesa(2, F, "19:00", "web", snap({ reservas })))).toBe("sin_cupo");
  });
  it("1 persona sin compartida: ninguna mesa web la admite → grupo_grande", () => {
    expect(asignada(asignarMesa(1, F, "19:00", "web", snap()))).toBe("grupo_grande");
    expect(asignada(asignarMesa(5, F, "19:00", "web", snap()))).toBe("grupo_grande");
  });
  it("mesas inactivas o fuera de la web no cuentan para la web", () => {
    const mesas = MESAS.map((m) => (m.id === "1" ? { ...m, web: false } : m.id === "7" ? { ...m, activo: false } : m));
    expect(asignada(asignarMesa(2, F, "19:00", "web", snap({ mesas })))).toBe("8");
    expect(asignada(asignarMesa(2, F, "19:00", "panel", snap({ mesas })))).toBe("1");
  });
  it("si no hay propia, la compartida con menos lugares que alcance", () => {
    const otra = { ...COMPARTIDA, id: "10", orden: 10 };
    const reservas = [...["1", "7", "8"].map((mesaId) => reserva({ mesaId })), reserva({ mesaId: "10", personas: 5, compartida: true })];
    expect(asignada(asignarMesa(2, F, "19:00", "web", snap({ mesas: [...MESAS, COMPARTIDA, otra], reservas })))).toBe("10");
    expect(asignada(asignarMesa(4, F, "19:00", "web", snap({ mesas: [...MESAS, COMPARTIDA, otra], reservas: [...reservas, reserva({ mesaId: "2", personas: 4 }), reserva({ mesaId: "5", personas: 4 })] })))).toBe("9");
  });
  it("un bloqueo activo que cubre la hora: sin mesa", () => {
    expect(asignada(asignarMesa(2, F, "19:00", "web", snap({ bloqueos: [bloqueo({ horaDesde: "19:00", horaHasta: "20:00" })] })))).toBe("sin_cupo");
    expect(asignada(asignarMesa(2, F, "20:00", "web", snap({ bloqueos: [bloqueo({ horaDesde: "19:00", horaHasta: "20:00" })] })))).toBe("1");
  });
});

describe("bloqueoCubre", () => {
  it("días enteros, horas y anulados", () => {
    expect(bloqueoCubre(bloqueo({ desde: "2026-11-26", hasta: "2026-11-28" }), F, "19:00")).toBe(true);
    expect(bloqueoCubre(bloqueo({ estado: "anulado" }), F, "19:00")).toBe(false);
    expect(bloqueoCubre(bloqueo({ horaDesde: "18:00", horaHasta: "19:00" }), F, "19:00")).toBe(false);
    expect(bloqueoCubre(bloqueo({ horaDesde: "18:00", horaHasta: "19:00" }), F, "18:00")).toBe(true);
  });
});

describe("consultarVentana", () => {
  // Miércoles 25/11/2026, 17:30 en El Chaltén: hoy 18:00 y 19:00 quedan dentro de la anticipación.
  const ahora = new Date("2026-11-25T20:30:00Z");
  const ctx = (s: Partial<Snapshot> = {}) => ({ horarios: HORARIOS, config: CONFIG, ahora, snapshot: snap(s) });

  it("de hoy a hoy + 30 días, con el estado de cada hora", () => {
    const v = consultarVentana(2, ctx());
    expect(v.grupoGrande).toBe(false);
    expect(v.dias).toHaveLength(31);
    expect(v.dias[0]).toEqual({
      fecha: "2026-11-25",
      estado: "libre",
      horas: [
        { hora: "18:00", estado: "pasada", compartida: false },
        { hora: "19:00", estado: "pasada", compartida: false },
        { hora: "20:00", estado: "libre", compartida: false },
      ],
    });
  });

  it("día completo para 2, libre para 3", () => {
    const reservas = ["1", "7", "8"].map((mesaId) => reserva({ mesaId }));
    expect(consultarVentana(2, ctx({ reservas })).dias.find((d) => d.fecha === F)?.estado).toBe("completo");
    expect(consultarVentana(3, ctx({ reservas })).dias.find((d) => d.fecha === F)?.estado).toBe("libre");
  });

  it("día cerrado por bloqueo de día entero; hora bloqueada", () => {
    const d1 = consultarVentana(2, ctx({ bloqueos: [bloqueo({})] })).dias.find((d) => d.fecha === F)!;
    expect(d1.estado).toBe("cerrado");
    expect(d1.horas.every((h) => h.estado === "bloqueada")).toBe(true);
    const d2 = consultarVentana(2, ctx({ bloqueos: [bloqueo({ horaDesde: "18:00", horaHasta: "19:00" })] })).dias.find((d) => d.fecha === F)!;
    expect(d2.estado).toBe("libre");
    expect(d2.horas.map((h) => h.estado)).toEqual(["bloqueada", "libre", "libre"]);
  });

  it("un día sin Horarios no abre", () => {
    const horarios = HORARIOS.filter((h) => h.diaSemana !== 5);
    const v = consultarVentana(2, { ...ctx(), horarios });
    expect(v.dias.find((d) => d.fecha === F)).toEqual({ fecha: F, estado: "no_abre", horas: [] });
  });

  it("1 persona sin compartida: grupo_grande; con compartida: compartida y su foto", () => {
    expect(consultarVentana(1, ctx()).grupoGrande).toBe(true);
    const d = consultarVentana(1, ctx({ mesas: [...MESAS, COMPARTIDA] })).dias.find((x) => x.fecha === F)!;
    expect(d).toMatchObject({ estado: "compartida", foto: "salon" });
    expect(d.horas.every((h) => h.estado === "compartida" && h.compartida)).toBe(true);
  });

  it("al widget nunca le llega una mesa ni una reserva", () => {
    const todo = JSON.stringify(ventanaPorPersonas(ctx({ reservas: [reserva({ mesaId: "1" })] })));
    expect(todo).not.toMatch(/mesa|Dupont|"id"/i);
  });

  it("de 1 a max_personas_reserva", () => {
    expect(Object.keys(ventanaPorPersonas(ctx()))).toEqual(["1", "2", "3", "4"]);
  });

  it("sin pasar de la mesa web activa más grande, aunque Config diga 100", () => {
    const grande = { ...ctx(), config: { ...CONFIG, max_personas_reserva: 100 } };
    expect(Object.keys(ventanaPorPersonas(grande))).toEqual(["1", "2", "3", "4"]);
    const conCompartida = { ...grande, snapshot: snap({ mesas: [...MESAS, COMPARTIDA, { ...COMPARTIDA, id: "11", maxPersonas: 20, web: false }] }) };
    expect(Object.keys(ventanaPorPersonas(conCompartida))).toHaveLength(8);
    expect(ventanaPorPersonas({ ...grande, snapshot: snap({ mesas: [] }) })).toEqual({});
  });
});
