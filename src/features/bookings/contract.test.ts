import { describe, expect, it } from "vitest";
import { CODIGOS_ERROR, ajustarVentana, esPasada, estadoDelDia, horasDelDia, ventanaReserva, type HoraVentana, type Horario } from "./contract";
import { CONFIG_POR_DEFECTO } from "@/features/config/types";

const config = { ...CONFIG_POR_DEFECTO };
// Miércoles 25/11/2026, 18:00 en El Chaltén (21:00 UTC).
const ahora = new Date("2026-11-25T21:00:00Z");
const h = (hora: string, estado: HoraVentana["estado"]): HoraVentana => ({ hora, estado, compartida: estado === "compartida" });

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

  it("horas activas del día, ordenadas y sin repetir", () => {
    const horarios: Horario[] = [
      { diaSemana: 1, hora: "20:00", activo: true },
      { diaSemana: 1, hora: "18:00", activo: true },
      { diaSemana: 1, hora: "19:00", activo: false },
      { diaSemana: 1, hora: "18:00", activo: true },
      { diaSemana: 2, hora: "19:00", activo: true },
    ];
    expect(horasDelDia(horarios, 1)).toEqual(["18:00", "20:00"]);
  });

  it("una hora dentro de la anticipación ya pasó para la web", () => {
    // 18:00 + 120 min = 20:00
    expect(esPasada("2026-11-25", "19:00", ahora, config)).toBe(true);
    expect(esPasada("2026-11-25", "20:00", ahora, config)).toBe(false);
  });
});

describe("estado del día", () => {
  it("libre si alguna hora está libre; compartida si solo queda compartida", () => {
    expect(estadoDelDia([h("18:00", "completo"), h("19:00", "libre")])).toBe("libre");
    expect(estadoDelDia([h("18:00", "compartida"), h("19:00", "completo")])).toBe("compartida");
  });
  it("completo, cerrado y no_abre", () => {
    expect(estadoDelDia([h("18:00", "completo"), h("19:00", "bloqueada")])).toBe("completo");
    expect(estadoDelDia([h("18:00", "bloqueada"), h("19:00", "bloqueada")])).toBe("cerrado");
    expect(estadoDelDia([h("18:00", "pasada"), h("19:00", "bloqueada")])).toBe("cerrado");
    expect(estadoDelDia([])).toBe("no_abre");
  });
  it("con todas las horas pasadas, el día sale de la tira", () => {
    expect(estadoDelDia([h("18:00", "pasada"), h("19:00", "pasada")])).toBeNull();
  });
});

describe("ajustarVentana (reloj del navegador)", () => {
  const v = {
    grupoGrande: false,
    dias: [
      { fecha: "2026-11-24", estado: "libre" as const, horas: [h("20:00", "libre")] },
      { fecha: "2026-11-25", estado: "libre" as const, horas: [h("18:00", "libre"), h("19:00", "libre"), h("20:00", "libre")] },
      { fecha: "2026-11-26", estado: "libre" as const, horas: [h("18:00", "libre")] },
    ],
  };

  it("saca los días que ya pasaron y marca las horas dentro de la anticipación", () => {
    const r = ajustarVentana(v, ahora, config);
    expect(r.dias.map((d) => d.fecha)).toEqual(["2026-11-25", "2026-11-26"]);
    expect(r.dias[0].horas.map((x) => x.estado)).toEqual(["pasada", "pasada", "libre"]);
    expect(r.dias[0].estado).toBe("libre");
  });

  it("un día que se quedó sin horas reservables sale de la tira", () => {
    const tarde = new Date("2026-11-25T22:30:00Z"); // 19:30
    expect(ajustarVentana(v, tarde, config).dias.map((d) => d.fecha)).toEqual(["2026-11-26"]);
  });
});

describe("códigos de error", () => {
  it("son los de AD-15", () => {
    expect(CODIGOS_ERROR).toEqual(["sin_cupo", "solo_compartida", "fuera_de_ventana", "grupo_grande", "datos_invalidos", "ocupado_reintentar", "servicio_no_disponible"]);
  });
});
