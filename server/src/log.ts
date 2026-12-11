import pino, { type DestinationStream } from 'pino';

// Allow-list, not deny-list: anything not named here is dropped before it is written,
// so journal text, transcripts, headers and tokens can never reach the log (FR-043).
const ALLOWED = new Set([
  'reqId', 'req', 'res', 'responseTime', 'err', 'operationId', 'stage', 'kind', 'code',
  'durationMs', 'event', 'documentId', 'attempt', 'route',
]);

const serializers = {
  req: (r: { method?: string; routeOptions?: { url?: string }; url?: string }) => ({
    method: r.method,
    route: r.routeOptions?.url ?? r.url?.split('?')[0],
  }),
  res: (r: { statusCode?: number }) => ({ statusCode: r.statusCode }),
  // Error messages may echo provider responses or content: keep type and code only.
  err: (e: Error & { code?: unknown }) => ({ type: e.name, ...(e.code ? { code: e.code } : {}) }),
};

export function createLogger(destination?: DestinationStream) {
  return pino(
    {
      serializers,
      formatters: {
        log: (obj) => Object.fromEntries(Object.entries(obj).filter(([k]) => ALLOWED.has(k))),
      },
    },
    destination,
  );
}

export type Logger = ReturnType<typeof createLogger>;
