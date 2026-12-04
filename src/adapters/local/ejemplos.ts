// Reservas y bloqueos de ejemplo para DATA_SOURCE=local, relativos a hoy, para recorrer el panel: el servicio de
// la noche, una reserva para revisar, un mail que falló, un día cerrado con reservas, un cierre de varios días y
// unas horas cerradas. Solo en desarrollo: nunca llegan a una planilla real (AD-1).
import { ulid } from "ulid";
import { bloqueoACeldas, reservaACeldas, type Valores } from "@/adapters/sheets/parsers";
import { ordenarFila } from "@/adapters/sheets/tabla";
import type { Bloqueo, Reserva } from "@/features/reservas/tipos";
import { fechaEnChalten, instante, sumarDias, sumarMinutos } from "@/lib/fechas";

export function ejemplosPanel(encabezadoReservas: Valores[number], encabezadoBloqueos: Valores[number], ahora: Date): { Reservas: Valores; Bloqueos: Valores } {
  const hoy = fechaEnChalten(ahora);
  const dia = (n: number) => sumarDias(hoy, n);
  const hace = (min: number) => sumarMinutos(ahora, -min).toISOString();
  const a = (fecha: string, hora: string) => instante(fecha, hora).toISOString();

  const r = (p: Partial<Reserva> & Pick<Reserva, "fecha" | "hora" | "personas" | "nombre" | "mesaId">): Reserva => ({
    id: ulid(),
    telefono: "+5492962123456",
    email: `${p.nombre.toLowerCase().replace(/[^a-z]/g, "")}@example.com`,
    idioma: "es",
    compartida: false,
    forzada: false,
    estado: "confirmada",
    origen: "web",
    creadoEn: hace(60 * 30),
    actualizadoEn: hace(60 * 30),
    ...p,
  });

  const reservas: Reserva[] = [
    // Hoy: el servicio de la noche (Flujo 3).
    r({ fecha: hoy, hora: "18:00", personas: 2, nombre: "Dupont", mesaId: "1", idioma: "fr", telefono: "+33612345678", nota: "C’est notre anniversaire" }),
    r({ fecha: hoy, hora: "18:00", personas: 3, nombre: "Rossi", mesaId: "6", llegoEn: a(hoy, "17:58"), origen: "panel" }),
    r({ fecha: hoy, hora: "19:00", personas: 4, nombre: "Müller", mesaId: "5", idioma: "en", telefono: "+447911123401" }),
    r({ fecha: hoy, hora: "18:00", personas: 2, nombre: "García", mesaId: "7", llegoEn: a(hoy, "18:05") }),
    r({ fecha: hoy, hora: "20:00", personas: 2, nombre: "Camille", mesaId: "8", idioma: "fr", telefono: "+33698765432", creadoEn: hace(90), actualizadoEn: hace(90) }),
    // En una mesa que no está en Mesas: "Sin mesa · revisar".
    r({ fecha: hoy, hora: "20:00", personas: 2, nombre: "Sosa", mesaId: "3" }),
    r({ fecha: hoy, hora: "19:00", personas: 2, nombre: "Pérez", mesaId: "6", estado: "cancelada", actualizadoEn: hace(120) }),
    // Ayer.
    r({ fecha: dia(-1), hora: "20:00", personas: 2, nombre: "Brown", mesaId: "7", idioma: "en", llegoEn: a(dia(-1), "20:02"), liberadaEn: a(dia(-1), "21:40") }),
    // Mañana: Okafor pasa de 3 a 4 (Flujo 7) con la mesa 2 ocupada.
    r({ fecha: dia(1), hora: "19:00", personas: 3, nombre: "Okafor", mesaId: "6", idioma: "en", telefono: "+447911123402", creadoEn: hace(30), actualizadoEn: hace(30) }),
    r({ fecha: dia(1), hora: "19:00", personas: 4, nombre: "Lee", mesaId: "2", idioma: "en", telefono: "+447911123403" }),
    r({ fecha: dia(1), hora: "20:00", personas: 2, nombre: "Tanaka", mesaId: "1", idioma: "en", telefono: "+447911123404", avisoError: "confirmacion" }),
    // Un día cerrado que tiene reservas (Flujo 5).
    r({ fecha: dia(3), hora: "19:00", personas: 2, nombre: "Novak", mesaId: "1", idioma: "en", telefono: "+447911123405" }),
    r({ fecha: dia(4), hora: "20:00", personas: 3, nombre: "Ibarra", mesaId: "6" }),
  ];

  const b = (p: Partial<Bloqueo> & Pick<Bloqueo, "desde" | "hasta">): Bloqueo => ({ id: ulid(), estado: "activo", creadoPor: "equipo@elmuro.local", creadoEn: hace(60 * 48), ...p });
  const bloqueos: Bloqueo[] = [
    b({ desde: dia(3), hasta: dia(3), motivo: "Franco del equipo" }),
    b({ desde: dia(5), hasta: dia(5), horaDesde: "18:00", horaHasta: "19:00", motivo: "Evento privado" }),
    b({ desde: dia(10), hasta: dia(12), motivo: "Mantenimiento" }),
  ];

  return {
    Reservas: [[...encabezadoReservas], ...reservas.map((x) => ordenarFila(encabezadoReservas, reservaACeldas(x)))],
    Bloqueos: [[...encabezadoBloqueos], ...bloqueos.map((x) => ordenarFila(encabezadoBloqueos, bloqueoACeldas(x)))],
  };
}
