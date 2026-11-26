// Logs estructurados { evento, reservaId?, error? }, sin datos personales.
export type EventoLog = { evento: string; reservaId?: string; error?: unknown; [extra: string]: unknown };

function serializar(error: unknown) {
  if (error instanceof Error) return { nombre: error.name, mensaje: error.message };
  return error;
}

export function log(e: EventoLog) {
  if (process.env.VITEST) return;
  const { error, ...resto } = e;
  console.warn(JSON.stringify(error === undefined ? resto : { ...resto, error: serializar(error) }));
}
