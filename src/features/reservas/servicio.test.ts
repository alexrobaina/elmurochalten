// Servicio de reservas (AD-3, AD-5, AD-6, AD-15) con el repo local en memoria, candado en memoria y un mailer
// de prueba. Matriz de casos del spec "Reservas online por mesas".
import { beforeEach, describe, expect, it } from "vitest";
import { reiniciarLocal, reservasRepo } from "@/adapters/local";
import { candadoMemoria } from "@/adapters/lock/memoria";
import type { Mail, Mailer } from "@/features/avisos/puerto";
import { falla, ok } from "@/lib/resultado";
import type { EntradaReserva } from "./contrato";
import { firmar, linkCancelacion, rutaReserva } from "./enlace";
import { asignarMesa } from "./mesas";
import type { ReservasRepo } from "./puerto";
import { cancelarReserva, crearReserva, verReserva, type DepsReservas } from "./servicio";
import { COMPARTIDA } from "./fixtures.test-utils";

// Miércoles 25/11/2026, 15:00 en El Chaltén.
const AHORA = new Date("2026-11-25T18:00:00Z");
const SECRETO = "s".repeat(40);
let n = 0;
const clave = () => `01JDQ8Z6V3X9K2M4N5P6Q7${String(++n).padStart(4, "0")}`.slice(0, 26);

const entrada = (e: Partial<EntradaReserva> = {}): EntradaReserva => ({
  clave: clave(),
  fecha: "2026-11-25",
  hora: "20:00",
  personas: 2,
  nombre: "Camille",
  telefono: "+33612345678",
  email: "camille@example.com",
  idioma: "fr",
  acepta_compartida: false,
  ...e,
});

function mailerDePrueba(falla_ = false) {
  const enviados: Mail[] = [];
  const mailer: Mailer = {
    async enviar(m) {
      enviados.push(m);
      return falla_ ? falla("mail_fallido") : ok(null);
    },
  };
  return { mailer, enviados };
}

function deps(p: Partial<DepsReservas> = {}): DepsReservas & { enviados: Mail[] } {
  const { mailer, enviados } = mailerDePrueba();
  return {
    repo: reservasRepo,
    candado: candadoMemoria(),
    mailer,
    entorno: "test",
    secreto: SECRETO,
    base: "https://elmuro.test",
    urlFotoMail: (c) => `https://elmuro.test/img/${c}-600.jpg`,
    ahora: () => AHORA,
    esperaCandadoMs: 200,
    enviados,
    ...p,
  };
}

/** Repo local con una mesa compartida de más (para los casos de compartida). */
const conCompartida = (base: ReservasRepo = reservasRepo): ReservasRepo => ({
  ...base,
  async leerParaEscribir() {
    const r = await base.leerParaEscribir();
    return r.ok ? ok({ ...r.data, mesas: [...r.data.mesas, COMPARTIDA] }) : r;
  },
});

const filas = async () => {
  const r = await reservasRepo.leerSnapshot();
  if (!r.ok) throw new Error("sin repo");
  return r.data.reservas;
};

beforeEach(() => reiniciarLocal());

describe("crearReserva", () => {
  it("pareja, mesa propia libre: confirmada con la mesa 1, mail de confirmación y el link firmado", async () => {
    const d = deps();
    const r = await crearReserva(entrada(), d);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.reserva).toMatchObject({ estado: "confirmada", mesaId: "1", compartida: false, origen: "web", personas: 2 });
    expect(r.data.linkCancelacion).toBe(`https://elmuro.test/fr/reserva/${r.data.reserva.id}?f=${firmar(r.data.reserva.id, SECRETO)}`);
    expect(await filas()).toHaveLength(1);
    expect(d.enviados).toHaveLength(1);
    expect(d.enviados[0]).toMatchObject({ para: "camille@example.com", idioma: "fr" });
    expect(d.enviados[0].texto).toContain("15 minutes");
    expect(d.enviados[0].texto).toContain(r.data.linkCancelacion);
    expect(d.enviados[0].texto).not.toMatch(/table 1\b|mesa 1\b/i);
  });

  it("mesa 1 reservada el mismo día a las 20: a las 18 se asigna la 7", async () => {
    await crearReserva(entrada({ fecha: "2026-11-27", hora: "20:00" }), deps());
    const r = await crearReserva(entrada({ fecha: "2026-11-27", hora: "18:00" }), deps());
    expect(r.ok && r.data.reserva.mesaId).toBe("7");
  });

  it("día lleno: sin_cupo con la ventana recalculada (el día pasa a completo)", async () => {
    for (let i = 0; i < 3; i++) expect((await crearReserva(entrada({ fecha: "2026-11-27" }), deps())).ok).toBe(true);
    const r = await crearReserva(entrada({ fecha: "2026-11-27", hora: "19:00" }), deps());
    expect(r).toMatchObject({ ok: false, error: "sin_cupo" });
    if (r.ok) return;
    expect(r.ventana?.[2].dias.find((x) => x.fecha === "2026-11-27")?.estado).toBe("completo");
    expect(r.ventana?.[3].dias.find((x) => x.fecha === "2026-11-27")?.estado).toBe("libre");
  });

  it("1 persona sin compartida: grupo_grande", async () => {
    expect(await crearReserva(entrada({ personas: 1 }), deps())).toMatchObject({ ok: false, error: "grupo_grande" });
    expect(await crearReserva(entrada({ personas: 5 }), deps())).toMatchObject({ ok: false, error: "grupo_grande" });
  });

  it("solo queda compartida y no la aceptó: solo_compartida con la foto; con la casilla, confirmada y compartida", async () => {
    const d = deps({ repo: conCompartida() });
    for (let i = 0; i < 3; i++) await crearReserva(entrada({ fecha: "2026-11-27" }), d);
    const r = await crearReserva(entrada({ fecha: "2026-11-27", hora: "19:00" }), d);
    expect(r).toMatchObject({ ok: false, error: "solo_compartida", foto: "salon" });
    const c = await crearReserva(entrada({ fecha: "2026-11-27", hora: "19:00", acepta_compartida: true }), d);
    expect(c.ok && c.data).toMatchObject({ compartida: true, foto: "salon", reserva: { mesaId: "9", compartida: true } });
    const mail = d.enviados.at(-1)!;
    expect(mail.html).toContain("https://elmuro.test/img/salon-600.jpg");
    expect(mail.texto).toContain("table partagée");
  });

  it("reintento con la misma clave: una sola fila y el mismo ticket, sin otro mail", async () => {
    const d = deps();
    const e = entrada();
    const a = await crearReserva(e, d);
    const b = await crearReserva(e, d);
    expect(await filas()).toHaveLength(1);
    if (!a.ok || !b.ok) throw new Error("debería confirmar");
    expect(b.data.reserva).toMatchObject(a.data.reserva);
    expect(b.data.linkCancelacion).toBe(a.data.linkCancelacion);
    expect(d.enviados).toHaveLength(1);
  });

  it("la misma clave con otros datos no es un reintento: datos_invalidos, sin devolver la reserva de otro", async () => {
    const d = deps();
    const e = entrada();
    expect((await crearReserva(e, d)).ok).toBe(true);
    for (const cambio of [{ hora: "19:00" }, { fecha: "2026-11-26" }, { personas: 3 }, { email: "otra@example.com" }])
      expect(await crearReserva({ ...e, ...cambio }, d)).toEqual({ ok: false, error: "datos_invalidos" });
    const mayusculas = await crearReserva({ ...e, email: "CAMILLE@example.com", nombre: "Otro nombre" }, d);
    expect(mayusculas.ok).toBe(true);
    // Cancelada: tampoco es un reintento.
    await cancelarReserva(e.clave, firmar(e.clave, SECRETO), d);
    expect(await crearReserva(e, d)).toEqual({ ok: false, error: "datos_invalidos" });
    expect(await filas()).toHaveLength(1);
  });

  it("fuera de la ventana: hora que el día no ofrece, dentro de la anticipación, después de dias_reserva_max, bloqueada", async () => {
    const d = deps({ ahora: () => new Date("2026-11-25T21:30:00Z") }); // 18:30
    expect(await crearReserva(entrada({ hora: "21:30" }), d)).toMatchObject({ ok: false, error: "fuera_de_ventana" });
    expect(await crearReserva(entrada({ hora: "19:00" }), d)).toMatchObject({ ok: false, error: "fuera_de_ventana" });
    expect(await crearReserva(entrada({ fecha: "2027-01-10" }), d)).toMatchObject({ ok: false, error: "fuera_de_ventana" });
    reiniciarLocal({ Bloqueos: [["id", "desde", "hasta", "hora_desde", "hora_hasta", "motivo", "estado", "creado_por", "creado_en"], ["B1", "2026-11-27", "2026-11-27", "", "", "", "activo", "", ""]] });
    const r = await crearReserva(entrada({ fecha: "2026-11-27" }), d);
    expect(r).toMatchObject({ ok: false, error: "fuera_de_ventana" });
    expect(!r.ok && r.ventana?.[2].dias.find((x) => x.fecha === "2026-11-27")?.estado).toBe("cerrado");
  });

  it("candado ocupado: ocupado_reintentar sin escribir", async () => {
    const candado = candadoMemoria();
    await candado.tomar("lock:test:reservas", 10_000);
    expect(await crearReserva(entrada(), deps({ candado }))).toEqual({ ok: false, error: "ocupado_reintentar" });
    expect(await filas()).toHaveLength(0);
  });

  it("el candado es lock:<entorno>:reservas y se suelta siempre", async () => {
    const candado = candadoMemoria();
    await crearReserva(entrada(), deps({ candado }));
    expect(await candado.tomar("lock:test:reservas", 10)).not.toBeNull();
  });

  it("planilla caída al leer o al escribir: servicio_no_disponible", async () => {
    const leer: ReservasRepo = { ...reservasRepo, leerParaEscribir: async () => falla("servicio_no_disponible") };
    expect(await crearReserva(entrada(), deps({ repo: leer }))).toEqual({ ok: false, error: "servicio_no_disponible" });
    const escribir: ReservasRepo = { ...reservasRepo, agregarReserva: async () => falla("servicio_no_disponible") };
    expect(await crearReserva(entrada(), deps({ repo: escribir }))).toEqual({ ok: false, error: "servicio_no_disponible" });
    const excepcion: ReservasRepo = { ...reservasRepo, leerParaEscribir: async () => Promise.reject(new Error("503")) };
    const candado = candadoMemoria();
    expect(await crearReserva(entrada(), deps({ repo: excepcion, candado }))).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(await candado.tomar("lock:test:reservas", 10)).not.toBeNull();
  });

  it("no escribe si lectura + timeout de escritura + margen no entran en el candado de 10 s", async () => {
    let t = 0;
    const repo = (lectura: number): ReservasRepo => ({
      ...reservasRepo,
      async leerParaEscribir() {
        t += lectura;
        return reservasRepo.leerParaEscribir();
      },
    });
    // 5,5 s de lectura + 4 s de escritura + 1 s de margen = 10,5 s > 10 s.
    expect(await crearReserva(entrada(), deps({ repo: repo(5_500), ms: () => t }))).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(await filas()).toHaveLength(0);
    // 5 s de lectura todavía entra justo.
    t = 0;
    expect((await crearReserva(entrada(), deps({ repo: repo(5_000), ms: () => t }))).ok).toBe(true);
  });

  it("falla la escritura pero la fila quedó guardada (timeout después del éxito): ticket y mail", async () => {
    const d = deps({
      repo: {
        ...reservasRepo,
        async agregarReserva(r) {
          await reservasRepo.agregarReserva(r);
          return falla("servicio_no_disponible");
        },
      },
    });
    const r = await crearReserva(entrada(), d);
    expect(r.ok && r.data.reserva.mesaId).toBe("1");
    expect(await filas()).toHaveLength(1);
    expect(d.enviados).toHaveLength(1);
  });

  it("presupuesto de 8 s agotado: aborta antes de escribir", async () => {
    let t = 0;
    const lento: ReservasRepo = {
      ...reservasRepo,
      async leerParaEscribir() {
        t += 8_500;
        return reservasRepo.leerParaEscribir();
      },
    };
    expect(await crearReserva(entrada(), deps({ repo: lento, ms: () => t }))).toEqual({ ok: false, error: "servicio_no_disponible" });
    expect(await filas()).toHaveLength(0);
  });

  it("falla el mail: la reserva queda, se escribe aviso_error y el ticket sale igual", async () => {
    const { mailer } = mailerDePrueba(true);
    const r = await crearReserva(entrada(), deps({ mailer }));
    expect(r.ok).toBe(true);
    const [fila] = await filas();
    expect(fila).toMatchObject({ estado: "confirmada", avisoError: "confirmacion" });
  });

  it("10 reservas simultáneas por la última mesa: entra solo una", async () => {
    // Quedan solo la mesa 8 para 2 personas ese día.
    const d = deps({ esperaCandadoMs: 5_000 });
    await crearReserva(entrada({ fecha: "2026-11-28" }), d);
    await crearReserva(entrada({ fecha: "2026-11-28" }), d);
    const resultados = await Promise.all(Array.from({ length: 10 }, () => crearReserva(entrada({ fecha: "2026-11-28", hora: "19:00" }), d)));
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.filter((r) => !r.ok).map((r) => !r.ok && r.error)).toEqual(Array(9).fill("sin_cupo"));
    expect((await filas()).filter((f) => f.fecha === "2026-11-28")).toHaveLength(3);
  });
});

describe("cancelarReserva y la página de la reserva", () => {
  async function creada(d = deps()) {
    const r = await crearReserva(entrada({ fecha: "2026-11-27" }), d);
    if (!r.ok) throw new Error(r.error);
    return r.data.reserva;
  }

  it("el GET solo muestra: vigente, sin cambiar nada", async () => {
    const r = await creada();
    const v = await verReserva(r.id, firmar(r.id, SECRETO), deps());
    expect(v).toMatchObject({ estado: "vigente", reserva: { id: r.id } });
    expect((await filas())[0].estado).toBe("confirmada");
  });

  it("el POST cancela, manda el mail de cancelación y libera la mesa", async () => {
    const d = deps();
    const r = await creada(d);
    const c = await cancelarReserva(r.id, firmar(r.id, SECRETO), d);
    expect(c).toMatchObject({ ok: true, data: { estado: "cancelada" } });
    expect(d.enviados.at(-1)?.asunto).toMatch(/annulée/);
    const snap = await reservasRepo.leerSnapshot();
    expect(snap.ok && asignarMesa(2, "2026-11-27", "20:00", "web", snap.data)).toMatchObject({ ok: true, data: { id: "1" } });
    expect(await verReserva(r.id, firmar(r.id, SECRETO), d)).toMatchObject({ estado: "cancelada" });
    expect(await cancelarReserva(r.id, firmar(r.id, SECRETO), d)).toEqual({ ok: false, error: "ya_cancelada" });
  });

  it("link inválido: firma mala o id inexistente, sin datos personales", async () => {
    const r = await creada();
    expect(await verReserva(r.id, "firma-mala", deps())).toEqual({ estado: "invalido" });
    expect(await verReserva(r.id, firmar(r.id, "otro-secreto-".repeat(3)), deps())).toEqual({ estado: "invalido" });
    const inexistente = "01JDQ8Z6V3X9K2M4N5P6Q7R8S9";
    expect(await verReserva(inexistente, firmar(inexistente, SECRETO), deps())).toEqual({ estado: "invalido" });
    expect(await cancelarReserva(inexistente, firmar(inexistente, SECRETO), deps())).toEqual({ ok: false, error: "link_invalido" });
    expect(await cancelarReserva(r.id, "x", deps())).toEqual({ ok: false, error: "link_invalido" });
  });

  it("ya pasó: no se cancela", async () => {
    const r = await creada();
    const despues = deps({ ahora: () => new Date("2026-11-28T12:00:00Z") });
    expect(await verReserva(r.id, firmar(r.id, SECRETO), despues)).toMatchObject({ estado: "pasada" });
    expect(await cancelarReserva(r.id, firmar(r.id, SECRETO), despues)).toEqual({ ok: false, error: "pasada" });
  });

  it("firma válida y la lectura cacheada todavía sin la fila: se lee sin caché antes de decir link inválido", async () => {
    const r = await creada();
    const vieja: ReservasRepo = { ...reservasRepo, leerSnapshot: async () => ok({ mesas: [], reservas: [], bloqueos: [], problemas: [] }) };
    expect(await verReserva(r.id, firmar(r.id, SECRETO), deps({ repo: vieja }))).toMatchObject({ estado: "vigente", reserva: { id: r.id } });
    const inexistente = "01JDQ8Z6V3X9K2M4N5P6Q7R8S9";
    expect(await verReserva(inexistente, firmar(inexistente, SECRETO), deps({ repo: vieja }))).toEqual({ estado: "invalido" });
  });

  it("planilla caída en la página: error", async () => {
    const r = await creada();
    const caida: ReservasRepo = { ...reservasRepo, leerSnapshot: async () => falla("servicio_no_disponible") };
    expect(await verReserva(r.id, firmar(r.id, SECRETO), deps({ repo: caida }))).toEqual({ estado: "error" });
  });

  it("la ruta lleva el prefijo del idioma de la reserva", () => {
    expect(rutaReserva({ id: "X", idioma: "es" }, SECRETO)).toMatch(/^\/reserva\/X\?f=/);
    expect(rutaReserva({ id: "X", idioma: "en" }, SECRETO)).toMatch(/^\/en\/reserva\/X\?f=/);
    expect(linkCancelacion({ id: "X", idioma: "fr" }, { secreto: SECRETO, base: "https://a.b/" })).toMatch(/^https:\/\/a\.b\/fr\/reserva\/X\?f=/);
  });
});
