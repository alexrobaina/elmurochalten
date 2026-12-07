// Structured logs { event, bookingId?, error? }, with no personal data.
export type LogEvent = { event: string; bookingId?: string; error?: unknown; [extra: string]: unknown };

function serialize(error: unknown) {
  if (error instanceof Error) return { name: error.name, message: error.message };
  return error;
}

export function log(e: LogEvent) {
  if (process.env.VITEST) return;
  const { error, ...rest } = e;
  console.warn(JSON.stringify(error === undefined ? rest : { ...rest, error: serialize(error) }));
}
