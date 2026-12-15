function escapeCsvValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  // Excel ejecuta como formula lo que empieza por = + - @: el apostrofo lo deja como texto.
  const raw = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${text}` : text;
  if (/[",\r\n]/.test(raw)) return `"${raw.replace(/"/g, '""')}"`;
  return raw;
}

export function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  const header = columns.map(escapeCsvValue).join(",");
  const lines = rows.map((row) => columns.map((column) => escapeCsvValue(row[column])).join(","));
  return [header, ...lines].join("\r\n");
}
