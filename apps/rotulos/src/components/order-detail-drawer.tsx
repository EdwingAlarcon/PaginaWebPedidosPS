"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, Download, ImageDown, Lock, MessageCircle, Undo2 } from "lucide-react";
import { formatCop, formatDate } from "@/lib/format";
import { getBusinessStore } from "@/lib/business-store";
import { getLabelStore } from "@/lib/label-store";
import { buildOrderSummaryText, downloadOrderSummaryPdf } from "@/lib/order-summary";
import { buildWhatsAppLink } from "@/lib/whatsapp";
import { downloadBlob, renderOrderSummaryImage } from "@/lib/order-summary-image";
import { labelToShipmentTracking, type ShipmentTracking } from "@/lib/label-tracking";
import { buildOrderTimeline } from "@/lib/order-timeline";
import { summarizePayment } from "@/lib/payments";
import { getOrderLock, ORDER_LOCK_MESSAGES } from "@/lib/order-lock";
import type { LabelRecord } from "@/lib/types";
import type { OrderEdit, OrderPayment, OrderRecord } from "@/lib/business-types";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge, PaymentBadge, StatusBadge } from "@/components/ui/badge";
import { OrderPaymentsCard } from "@/components/order-payments-card";
import { useToast } from "@/components/ui/toast";

type OrderDetailDrawerProps = {
  order: OrderRecord;
  payments?: OrderPayment[];
  onEdit?: () => void;
  /** Completar el pedido (con opcion de registrar el pago del saldo). Solo se ofrece si esta pendiente. */
  onComplete?: () => void;
  /** Volver un pedido completado a pendiente para poder corregirlo. */
  onReopen?: () => void;
  onPaymentAdded?: (payment: OrderPayment) => void;
  onPaymentDeleted?: (paymentId: string) => void;
};

function valueOrDash(value: string | number | null | undefined): string {
  const text = String(value ?? "").trim();
  return text || "-";
}

function DetailRow({ label, value }: { label: string; value: string | number | null | undefined }) {
  return (
    <div className="flex justify-between gap-4 border-b border-border py-2 text-sm last:border-0">
      <dt className="text-foreground-muted">{label}</dt>
      <dd className="text-right font-medium text-foreground">{valueOrDash(value)}</dd>
    </div>
  );
}

function latestAdjustment(notes: string): string {
  const line = notes
    .split("\n")
    .map((item) => item.trim())
    .reverse()
    .find((item) => item.startsWith("AJUSTE:"));
  return line?.replace(/^AJUSTE:\s*/, "") ?? "";
}

const FIELD_LABELS: Record<string, string> = {
  customer: "Cliente",
  orderDate: "Fecha",
  status: "Estado",
  notes: "Notas",
  discount: "Descuento",
  shippingCost: "Envío",
  subtotal: "Subtotal",
  total: "Total",
};

const CURRENCY_FIELDS = new Set(["discount", "shippingCost", "subtotal", "total"]);

function formatEditValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "-";
  if (CURRENCY_FIELDS.has(field)) return formatCop(Number(value));
  if (field === "customer" && typeof value === "object") {
    return String((value as { fullName?: string }).fullName ?? "-");
  }
  return String(value);
}

type ItemChange = {
  id: string;
  productName: string;
  removed?: boolean;
  quantity?: { before: number; after: number };
  unitPrice?: { before: number; after: number };
};

function formatItemChange(item: ItemChange): string {
  if (item.removed) return "linea eliminada";
  const parts: string[] = [];
  if (item.quantity) parts.push(`cantidad ${item.quantity.before} -> ${item.quantity.after}`);
  if (item.unitPrice) parts.push(`precio ${formatCop(item.unitPrice.before)} -> ${formatCop(item.unitPrice.after)}`);
  return parts.join(", ");
}

function OrderEditEntry({ edit }: { edit: OrderEdit }) {
  const fieldEntries = Object.entries(edit.changes).filter(([key]) => key !== "items");
  const itemChanges = (edit.changes.items as ItemChange[] | undefined) ?? [];
  return (
    <div className="border-b border-border py-3 text-sm last:border-0">
      <div className="flex justify-between text-xs text-foreground-muted">
        <span>{new Date(edit.changedAt).toLocaleString("es-CO")}</span>
        <span>{edit.changedBy}</span>
      </div>
      <ul className="mt-1 space-y-1">
        {fieldEntries.map(([field, value]) => {
          const { before, after } = value as { before: unknown; after: unknown };
          return (
            <li key={field}>
              <span className="font-medium text-foreground">{FIELD_LABELS[field] ?? field}:</span>{" "}
              {formatEditValue(field, before)} -&gt; {formatEditValue(field, after)}
            </li>
          );
        })}
        {itemChanges.map((item) => (
          <li key={item.id}>
            <span className="font-medium text-foreground">{item.productName}:</span> {formatItemChange(item)}
          </li>
        ))}
      </ul>
      {edit.reason ? <p className="mt-1 text-xs text-foreground-muted">Motivo: {edit.reason}</p> : null}
    </div>
  );
}

export function OrderDetailDrawer({ order, payments = [], onEdit, onComplete, onReopen, onPaymentAdded, onPaymentDeleted }: OrderDetailDrawerProps) {
  const lock = getOrderLock(order, payments);
  const adjustment = latestAdjustment(order.notes);
  const [edits, setEdits] = useState<OrderEdit[]>([]);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingImage, setDownloadingImage] = useState(false);
  const [tracking, setTracking] = useState<ShipmentTracking | null>(null);
  const [orderLabel, setOrderLabel] = useState<LabelRecord | null>(null);
  const toast = useToast();

  function handleSendWhatsApp() {
    const text = buildOrderSummaryText(order, tracking);
    window.open(buildWhatsAppLink(order.customer.phone, text), "_blank", "noopener,noreferrer");
  }

  async function handleDownloadPdf() {
    setDownloadingPdf(true);
    try {
      await downloadOrderSummaryPdf({ order, tracking }, `pedido-${order.orderDate}.pdf`);
    } catch {
      toast.push({ variant: "danger", title: "No se pudo generar el PDF del pedido." });
    } finally {
      setDownloadingPdf(false);
    }
  }

  async function handleDownloadImage() {
    setDownloadingImage(true);
    try {
      const blob = await renderOrderSummaryImage(order, tracking);
      await downloadBlob(blob, `pedido-${order.orderDate}.png`);
    } catch {
      toast.push({ variant: "danger", title: "No se pudo generar la imagen del pedido." });
    } finally {
      setDownloadingImage(false);
    }
  }

  useEffect(() => {
    let active = true;
    getBusinessStore()
      .listOrderEdits(order.id)
      .then((result) => {
        if (active) setEdits(result);
      })
      .catch(() => {
        if (active) setEdits([]);
      });
    return () => {
      active = false;
    };
  }, [order.id]);

  useEffect(() => {
    let active = true;
    getLabelStore()
      .listLabels()
      .then((labels) => {
        if (!active) return;
        const label = labels.find((item) => item.orderId === order.id) ?? null;
        setOrderLabel(label);
        setTracking(labelToShipmentTracking(label));
      })
      .catch(() => {
        if (active) {
          setOrderLabel(null);
          setTracking(null);
        }
      });
    return () => {
      active = false;
    };
  }, [order.id]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={handleSendWhatsApp} disabled={!order.customer.phone}>
          <MessageCircle className="size-4" aria-hidden="true" />
          Enviar por WhatsApp
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={handleDownloadPdf} loading={downloadingPdf}>
          <Download className="size-4" aria-hidden="true" />
          Descargar PDF
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={handleDownloadImage} loading={downloadingImage}>
          <ImageDown className="size-4" aria-hidden="true" />
          Descargar imagen
        </Button>
        <Button type="button" variant="secondary" size="sm" asChild>
          <Link href={`/crear?fromOrderId=${order.id}`}>Generar rótulo</Link>
        </Button>
        {onComplete && order.status === "pending" ? (
          <Button type="button" size="sm" variant="secondary" onClick={onComplete}>
            <CheckCircle2 className="size-4" aria-hidden="true" />
            Marcar completado
          </Button>
        ) : null}
        {onEdit && !lock.locked ? (
          <Button type="button" size="sm" onClick={onEdit}>
            Editar pedido
          </Button>
        ) : null}
      </div>

      {lock.locked && lock.reason ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface-muted px-3 py-2 text-sm text-foreground-muted">
          <span className="flex items-center gap-2">
            <Lock className="size-4 shrink-0" aria-hidden="true" />
            {ORDER_LOCK_MESSAGES[lock.reason]}
          </span>
          {lock.reason === "completed" && onReopen ? (
            <Button type="button" size="sm" variant="secondary" onClick={onReopen}>
              <Undo2 className="size-4" aria-hidden="true" />
              Reabrir pedido
            </Button>
          ) : null}
        </div>
      ) : null}

      <Card className="shadow-none">
        <CardTitle>Productos</CardTitle>
        {order.items.length === 0 ? (
          <p className="mt-4 text-sm text-foreground-muted">Este pedido no tiene productos registrados.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase text-foreground-muted">
                  <th className="py-2 pr-3 text-left font-semibold">Producto</th>
                  <th className="px-3 py-2 text-left font-semibold">Código</th>
                  <th className="px-3 py-2 text-right font-semibold">Cant.</th>
                  <th className="px-3 py-2 text-right font-semibold">Precio</th>
                  <th className="py-2 pl-3 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((item) => (
                  <tr key={item.id} className="border-b border-border last:border-0">
                    <td className="py-2 pr-3">
                      <span className="block font-medium text-foreground">{item.productName}</span>
                      <span className="text-xs text-foreground-muted">{valueOrDash(item.category)}</span>
                    </td>
                    <td className="px-3 py-2 text-foreground-muted">{valueOrDash(item.productCode)}</td>
                    <td className="px-3 py-2 text-right text-foreground">{item.quantity}</td>
                    <td className="px-3 py-2 text-right text-foreground">{formatCop(item.unitPrice)}</td>
                    <td className="py-2 pl-3 text-right font-medium text-foreground">{formatCop(item.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="shadow-none">
        <div className="flex items-start justify-between gap-3">
          <CardTitle>Resumen</CardTitle>
          <div className="flex flex-wrap justify-end gap-2">
            {adjustment ? <Badge variant="primary">Pedido ajustado</Badge> : null}
            <PaymentBadge status={summarizePayment(order, payments).status} />
            <StatusBadge status={order.status} />
          </div>
        </div>
        <dl className="mt-4">
          {adjustment ? <DetailRow label="Último ajuste" value={adjustment} /> : null}
          <DetailRow label="Fecha" value={formatDate(order.orderDate)} />
          <DetailRow label="Subtotal" value={formatCop(order.subtotal)} />
          <DetailRow label="Descuento" value={formatCop(order.discount)} />
          <DetailRow label="Envío" value={formatCop(order.shippingCost)} />
          <DetailRow label="Total" value={formatCop(order.total)} />
          <DetailRow label="Notas" value={order.notes} />
        </dl>
      </Card>

      {onPaymentAdded && onPaymentDeleted ? (
        <OrderPaymentsCard
          order={order}
          payments={payments}
          onPaymentAdded={onPaymentAdded}
          onPaymentDeleted={onPaymentDeleted}
        />
      ) : null}

      <Card className="shadow-none">
        <CardTitle>Cliente</CardTitle>
        <dl className="mt-4">
          <DetailRow label="Nombre" value={order.customer.fullName} />
          <DetailRow label="Teléfono" value={order.customer.phone} />
          <DetailRow label="Email" value={order.customer.email} />
          <DetailRow label="Departamento" value={order.customer.department} />
          <DetailRow label="Ciudad" value={order.customer.city} />
          <DetailRow label="Localidad" value={order.customer.locality} />
          <DetailRow label="Barrio / sector" value={order.customer.neighborhood} />
          <DetailRow label="Dirección" value={order.customer.address} />
        </dl>
      </Card>

      <Card className="shadow-none">
        <CardTitle>Línea de tiempo</CardTitle>
        <ol className="mt-4 space-y-3 border-l border-border pl-4">
          {buildOrderTimeline(order, edits, payments, orderLabel).map((event) => (
            <li key={event.id} className="relative text-sm">
              <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-primary" aria-hidden="true" />
              <span className="block font-medium text-foreground">{event.title}</span>
              {event.detail ? <span className="block text-xs text-foreground-muted">{event.detail}</span> : null}
              <span className="block text-xs text-foreground-muted">{new Date(event.at).toLocaleString("es-CO")}</span>
            </li>
          ))}
        </ol>
      </Card>

      {edits.length > 0 ? (
        <Card className="shadow-none">
          <CardTitle>Historial de cambios</CardTitle>
          <div className="mt-4">
            {edits.map((edit) => (
              <OrderEditEntry key={edit.id} edit={edit} />
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
