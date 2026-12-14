import type { ProductCode } from "@/lib/business-types";

/**
 * Categoria propia del catalogo mensual del proveedor. Es la unica marca que
 * distingue los accesorios de los perfumes dentro de product_codes: el reemplazo
 * mensual solo puede tocar filas con esta categoria.
 */
export const ACCESSORY_CATEGORY = "ACCESORIOS CELESTE";

export function isAccessory(product: Pick<ProductCode, "category">): boolean {
  return product.category.trim().toUpperCase() === ACCESSORY_CATEGORY;
}

export type AccessoryRow = { code: string; productName: string; unitPrice: number };

export type AccessoryPlan = {
  /** Filas nuevas o cambiadas que se van a escribir. */
  write: AccessoryRow[];
  added: number;
  updated: number;
  unchanged: number;
  remove: ProductCode[];
  /** Codigos que ya pertenecen a otra categoria: nunca se sobrescriben. */
  conflicts: string[];
};

function splitLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === delimiter) {
      cells.push(cell);
      cell = "";
    } else cell += char;
  }
  cells.push(cell);
  return cells.map((value) => value.trim());
}

/** Excel en espanol puede guardar el CSV en Windows-1252; sin esto se rompen las tildes. */
export function decodeCsv(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}

/** Columnas: codigo, descripcion, precio. Separador ";" o ",". La primera fila es el encabezado. */
export function parseAccessoryCsv(text: string): { rows: AccessoryRow[]; errors: string[] } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const delimiter = (lines[0] ?? "").includes(";") ? ";" : ",";
  const byCode = new Map<string, AccessoryRow>();
  const errors: string[] = [];

  lines.slice(1).forEach((line, index) => {
    if (!line.replace(/[;,\s]/g, "")) return;
    const [rawCode = "", rawName = "", rawPrice = ""] = splitLine(line, delimiter);
    const code = rawCode.replace(/\s+/g, "").toUpperCase();
    const productName = rawName.replace(/\s+/g, " ").toUpperCase();
    const price = rawPrice.replace(/[$\s]/g, "");
    const unitPrice = /^(\d+|\d{1,3}(\.\d{3})+)$/.test(price) ? Number(price.replace(/\./g, "")) : 0;
    const where = `Fila ${index + 2}`;

    if (!code || !productName) errors.push(`${where}: falta el código o la descripción.`);
    else if (unitPrice <= 0) errors.push(`${where} (${code}): precio no válido "${rawPrice}".`);
    else {
      const previous = byCode.get(code);
      if (previous && (previous.unitPrice !== unitPrice || previous.productName !== productName)) {
        errors.push(`${where}: el código ${code} está repetido con datos distintos.`);
      } else byCode.set(code, { code, productName, unitPrice });
    }
  });

  return { rows: [...byCode.values()], errors };
}

function nameKey(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
}

/** Al elegir por nombre se toma el primer codigo: las descripciones repetidas llevan el codigo al final. */
export function disambiguateNames(rows: AccessoryRow[]): AccessoryRow[] {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(nameKey(row.productName), (counts.get(nameKey(row.productName)) ?? 0) + 1);
  return rows.map((row) =>
    (counts.get(nameKey(row.productName)) ?? 0) > 1 ? { ...row, productName: `${row.productName} (${row.code})` } : row,
  );
}

export function planAccessoryImport(rows: AccessoryRow[], existing: ProductCode[]): AccessoryPlan {
  const byCode = new Map(existing.map((product) => [product.code.trim().toUpperCase(), product]));
  const incoming = new Set(rows.map((row) => row.code));
  const plan: AccessoryPlan = { write: [], added: 0, updated: 0, unchanged: 0, remove: [], conflicts: [] };

  for (const row of disambiguateNames(rows)) {
    const current = byCode.get(row.code);
    if (current && !isAccessory(current)) plan.conflicts.push(row.code);
    else if (!current) {
      plan.added += 1;
      plan.write.push(row);
    } else if (current.unitPrice !== row.unitPrice || current.productName !== row.productName) {
      plan.updated += 1;
      plan.write.push(row);
    } else plan.unchanged += 1;
  }

  plan.remove = existing.filter((product) => isAccessory(product) && !incoming.has(product.code.trim().toUpperCase()));
  return plan;
}
