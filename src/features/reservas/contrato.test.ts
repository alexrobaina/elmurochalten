import { describe, expect, it } from "vitest";
import { CODIGOS_ERROR, consultarDisponibilidad, ventanaReserva, type Horario } from "./contrato";
import { CONFIG_POR_DEFECTO } from "@/features/config/tipos";

const config = { ...CONFIG_POR_DEFECTO };
const horarios: Horario[] = [1, 2, 3, 4, 5, 6, 7].flatMap((d) =>
  ["19:30", "20:00", "22:30"].map((hora) => ({ diaSemana: d, hora, activo: !(d === 1 && hora === "22:30") })),
);
// Martes 25/11/2026, 18:00 en El Chaltén (21:00 UTC).
const ahora = new Date("2026-11-25T21:00:00Z");

describe("ventana del widget", () => {
  it("de hoy + minutos_anticipacion_min a hoy + dias_reserva_max", () => {
    expect(ventanaReserva(ahora, config)).toEqual({ desde: "2026-11-25", hasta: "2026-12-25" });
  });

  it("si la anticipación pasa la medianoche, arranca mañana", () => {
    const tarde = new Date("2026-11-26T02:30:00Z"); // 23:30 en El Chaltén
    expect(ventanaReserva(tarde, config).desde).toBe("2026-11-26");
  });

  it("usa la hora de El Chaltén, no la UTC", () => {
    // 01:00 UTC del 26 son las 22:00 del 25 en El Chaltén.
    const v = ventanaReserva(new Date("2026-11-26T01:00:00Z"), { ...config, minutos_anticipacion_min: 0 });
    expect(v.desde).toBe("2026-11-25");
  });
});

describe("consultarDisponibilidad", () => {
  const ctx = { horarios, config, ahora };

  it("hoy: solo horarios después de la anticipación", () => {
    // 18:00 + 120 min = 20:00
    expect(consultarDisponibilidad("2026-11-25", 2, ctx)).toEqual({ ok: true, data: ["20:00", "22:30"] });
  });

  it("respeta los horarios inactivos del día (lunes sin 22:30)", () => {
    expect(consultarDisponibilidad("2026-11-30", 2, ctx)).toEqual({ ok: true, data: ["19:30", "20:00"] });
  });

  it("fuera de la ventana", () => {
    expect(consultarDisponibilidad("2026-11-24", 2, ctx)).toEqual({ ok: false, error: "fuera_de_ventana" });
    expect(consultarDisponibilidad("2026-12-26", 2, ctx)).toEqual({ ok: false, error: "fuera_de_ventana" });
    expect(consultarDisponibilidad("2026-12-25", 2, ctx).ok).toBe(true);
  });

  it("grupo grande y datos inválidos", () => {
    expect(consultarDisponibilidad("2026-11-27", 9, ctx)).toEqual({ ok: false, error: "grupo_grande" });
    expect(consultarDisponibilidad("2026-11-27", 0, ctx)).toEqual({ ok: false, error: "datos_invalidos" });
    expect(consultarDisponibilidad("27/11", 2, ctx)).toEqual({ ok: false, error: "datos_invalidos" });
  });

  it("más personas que la capacidad del salón: sin cupo", () => {
    expect(consultarDisponibilidad("2026-11-27", 6, { ...ctx, config: { ...config, capacidad_salon: 4 } })).toEqual({ ok: false, error: "sin_cupo" });
  });

  it("los códigos de error son los de AD-15", () => {
    expect(CODIGOS_ERROR).toEqual(["sin_cupo", "fuera_de_ventana", "grupo_grande", "datos_invalidos", "ocupado_reintentar", "servicio_no_disponible"]);
  });
});
