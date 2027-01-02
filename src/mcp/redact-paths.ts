import { isAbsolute } from 'node:path';

const REDACTED = '[REDACTED]';

/**
 * Replace absolute path strings with a placeholder, recursively.
 * @param value - JSON-compatible config value.
 * @returns A copy with absolute paths redacted.
 */
export function redactAbsolutePaths(value: unknown): unknown {
  if (typeof value === 'string') {
    return isAbsolute(value) ? REDACTED : value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => redactAbsolutePaths(entry));
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
        key,
        redactAbsolutePaths(entry),
      ]),
    );
  }
  return value;
}
