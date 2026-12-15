import type { OrderRecord } from "@/lib/business-types";

export type SupplierLine = { code: string; productName: string; quantity: number; customers: string[] };

/** Los perfumes (codigos PS-) no se le piden al proveedor de accesorios. */
function isPerfumeItem(item: { productCode: string; category: string }): boolean {
  return item.productCode.trim().toUpperCase().startsWith("PS-") || ["HOMBRE", "MUJER"].includes(item.category.trim().toUpperCase());
}

export function buildSupplierOrder(orders: OrderRecord[]): SupplierLine[] {
  const lines = new Map<string, SupplierLine>();
  for (const order of orders) {
    for (const item of order.items) {
      if (isPerfumeItem(item)) continue;
      const code = item.productCode.trim().toUpperCase();
      const key = code || item.productName.trim().toUpperCase();
      const line = lines.get(key) ?? { code, productName: item.productName, quantity: 0, customers: [] };
      line.quantity += item.quantity;
      const customer = order.customer.fullName;
      if (customer && !line.customers.includes(customer)) line.customers.push(customer);
      lines.set(key, line);
    }
  }
  return [...lines.values()].sort((a, b) => (a.code || a.productName).localeCompare(b.code || b.productName, "es", { numeric: true }));
}

export function supplierOrderText(lines: SupplierLine[]): string {
  return lines.map((line) => `${line.quantity} x ${line.code || line.productName}${line.code ? ` - ${line.productName}` : ""}`).join("\n");
}
