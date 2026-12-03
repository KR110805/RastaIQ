export type LogLevel = 'info' | 'warn' | 'error';

const REDACTED_KEYS = new Set([
  'authorization',
  'apikey',
  'api_key',
  'gemini_api_key',
  'token',
  'idtoken',
  'password',
  'secret',
  'admin_bootstrap_secret',
  'imagebase64',
  'beforeimagebase64',
  'afterimagebase64',
]);

function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (value.startsWith('Bearer ')) return 'Bearer [REDACTED]';
    if (value.length > 500) return `${value.slice(0, 120)}... [truncated ${value.length} chars]`;
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function logEvent(
  level: LogLevel,
  message: string,
  meta: Record<string, unknown> = {}
): void {
  const entry = {
    severity: level.toUpperCase(),
    timestamp: new Date().toISOString(),
    service: 'rastiq-api',
    message,
    ...((redactValue(meta) as Record<string, unknown>) || {}),
  };

  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}
