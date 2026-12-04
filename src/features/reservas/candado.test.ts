// avisarYRegistrar (AD-6, AD-14): si el mail falla, escribe `aviso_error` con su propia lectura bajo el candado.
// En Sheets la fila se ubica con la lectura de la misma operación: sin esa lectura, la escritura no tiene dónde ir.
import { beforeEach, describe, expect, it } from "vitest";
import { reiniciarLocal, reservasRepo } from "@/adapters/local";
import { candadoMemoria } from "@/adapters/lock/memoria";
import type { Mailer } from "@/features/avisos/puerto";
import { falla } from "@/lib/resultado";
import { avisarYRegistrar, type DepsReservas } from "./candado";
import { CONFIG, reserva } from "./fixtures.test-utils";
import { crearReservaPanel } from "./panel";
import type { ReservasRepo } from "./puerto";

/** Un repo como el de Sheets: cada escritura exige una lectura bajo el candado después de la escritura anterior. */
function repoQueExigeLectura() {
  let leido = false;
  const escrituras: string[] = [];
  const repo: ReservasRepo = {
    ...reservasRepo,
    async leerParaEscribir() {
      leido = true;
      return reservasRepo.leerParaEscribir();
    },
    async agregarReserva(r) {
      if (!leido) return falla("servicio_no_disponible");
      leido = false;
      escrituras.push("agregar");
      return reservasRepo.agregarReserva(r);
    },
    async actualizarReserva(id, c) {
      if (!leido) return falla("servicio_no_disponible");
      leido = false;
      escrituras.push("actualizar");
      return reservasRepo.actualizarReserva(id, c);
    },
  };
  return { repo, escrituras };
}

const mailerQueFalla: Mailer = { enviar: async () => falla("mail_fallido") };

function deps(repo: ReservasRepo): DepsReservas {
  return {
    repo,
    candado: candadoMemoria(),
    mailer: mailerQueFalla,
    entorno: "test",
    secreto: "s".repeat(40),
    base: "https://elmuro.test",
    urlFotoMail: () => undefined,
    ahora: () => new Date("2026-11-27T21:16:00Z"),
    esperaCandadoMs: 100,
  };
}

beforeEach(() => reiniciarLocal());

describe("avisarYRegistrar", () => {
  it("con el mail caído, lee bajo el candado y después escribe aviso_error", async () => {
    const { repo, escrituras } = repoQueExigeLectura();
    const r = await crearReservaPanel(
      { clave: "01JDQ8Z6V3X9K2M4N5P6Q7R8S9", fecha: "2026-11-28", hora: "19:00", personas: 2, nombre: "Smith", telefono: "+447911123456", email: "s@example.com", idioma: "en" },
      deps(repo),
    );
    expect(r).toMatchObject({ ok: true, data: { mailEnviado: false } });
    expect(escrituras).toEqual(["agregar", "actualizar"]);
    const l = await reservasRepo.leerParaEscribir();
    expect(l.ok && l.data.reservas[0].avisoError).toBe("confirmacion");
  });

  it("si la reserva ya no está en la lectura, no escribe", async () => {
    const { repo, escrituras } = repoQueExigeLectura();
    const fantasma = reserva({ id: "NOESTA" });
    expect(await avisarYRegistrar(deps(repo), "confirmacion", fantasma, { compartida: false }, CONFIG)).toBe(false);
    expect(escrituras).toEqual([]);
  });
});
