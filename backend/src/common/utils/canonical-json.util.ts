function normalize(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => normalize(item));
  if (typeof value === 'object') {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((accumulator, key) => {
        accumulator[key] = normalize((value as Record<string, unknown>)[key]);
        return accumulator;
      }, {});
  }
  return value;
}

/**
 * Serialización canónica usada para calcular el hash de una solicitud idempotente.
 * El orden de las claves no altera el resultado.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalize(value));
}
