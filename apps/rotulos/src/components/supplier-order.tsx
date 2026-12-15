"use client";

import { useState } from "react";
import { ClipboardCopy } from "lucide-react";
import { getBusinessStore } from "@/lib/business-store";
import type { OrderRecord } from "@/lib/business-types";
import { formatDate } from "@/lib/format";
import { buildSupplierOrder, supplierOrderText } from "@/lib/supplier-order";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";

export function SupplierOrder() {
  const [orders, setOrders] = useState<OrderRecord[] | null>(null);
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const toast = useToast();

  async function load() {
    setLoading(true);
    try {
      const all = await getBusinessStore().listOrders();
      setOrders(all.filter((order) => order.status === "pending"));
      setExcluded(new Set());
    } catch {
      toast.push({ variant: "danger", title: "No se pudieron cargar los pedidos." });
    } finally {
      setLoading(false);
    }
  }

  const lines = buildSupplierOrder((orders ?? []).filter((order) => !excluded.has(order.id)));
  const units = lines.reduce((sum, line) => sum + line.quantity, 0);

  function toggle(id: string, included: boolean) {
    setExcluded((current) => {
      const next = new Set(current);
      if (included) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(supplierOrderText(lines));
      toast.push({ variant: "success", title: "Pedido copiado. Pégalo en WhatsApp." });
    } catch {
      toast.push({ variant: "danger", title: "No se pudo copiar." });
    }
  }

  return (
    <Card className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Pedido al proveedor</CardTitle>
          <p className="mt-1 text-sm text-foreground-muted">Suma los accesorios de los pedidos pendientes, por código.</p>
        </div>
        <Button type="button" variant="secondary" size="sm" loading={loading} onClick={load}>
          {orders ? "Actualizar" : "Armar pedido"}
        </Button>
      </div>

      {orders && orders.length === 0 ? <p className="text-sm text-foreground-muted">No hay pedidos pendientes.</p> : null}

      {orders && orders.length > 0 ? (
        <>
          <fieldset className="space-y-1">
            <legend className="text-xs font-medium text-foreground-muted">Quita los pedidos que ya hayas pedido</legend>
            {orders.map((order) => (
              <label key={order.id} className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox checked={!excluded.has(order.id)} onCheckedChange={(checked) => toggle(order.id, checked === true)} />
                <span>{order.customer.fullName} · {formatDate(order.orderDate)} · {order.items.length} producto(s)</span>
              </label>
            ))}
          </fieldset>
          <p className="text-sm font-medium text-foreground">{lines.length} códigos, {units} unidades</p>
          <ul className="max-h-72 overflow-auto rounded-md border border-border text-sm">
            {lines.map((line) => (
              <li key={line.code || line.productName} className="border-b border-border px-3 py-2 last:border-0">
                <span className="font-medium text-foreground">{line.quantity} x {line.code || "Sin código"}</span>
                <span className="text-foreground"> · {line.productName}</span>
                <span className="block text-xs text-foreground-muted">{line.customers.join(", ")}</span>
              </li>
            ))}
          </ul>
          <Button type="button" size="sm" onClick={copy} disabled={lines.length === 0}>
            <ClipboardCopy className="size-4" aria-hidden="true" />
            Copiar pedido
          </Button>
        </>
      ) : null}
    </Card>
  );
}
