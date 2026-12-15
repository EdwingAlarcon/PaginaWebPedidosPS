"use client";

import { formatDate } from "@/lib/format";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MoreHorizontal, Plus, Printer, Copy, Pencil, Trash2, Download, Truck, MessageCircle, Handshake } from "lucide-react";
import { getLabelStore } from "@/lib/label-store";
import type { LabelRecord } from "@/lib/types";
import { buildTrackingWhatsAppText, isPersonalDelivery, PERSONAL_DELIVERY_CARRIER } from "@/lib/label-tracking";
import { buildWhatsAppLink } from "@/lib/whatsapp";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Badge, LabelStatusBadge } from "@/components/ui/badge";
import { Button, IconButton } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TrackingDialog } from "@/components/tracking-dialog";
import { useToast } from "@/components/ui/toast";

export function HistoryTable({ labels }: { labels: LabelRecord[] }) {
  const [tableLabels, setTableLabels] = useState(labels);
  const [pendingDelete, setPendingDelete] = useState<LabelRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [trackingLabel, setTrackingLabel] = useState<LabelRecord | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const toast = useToast();

  async function saveTracking(trackingNumber: string, trackingUrl: string) {
    if (!trackingLabel) return;
    const store = getLabelStore();
    const settings = await store.getSettings();
    const updated = await store.saveLabel({ ...trackingLabel, trackingNumber, trackingUrl }, settings);
    setTableLabels((current) => current.map((label) => (label.id === updated.id ? updated : label)));
    setTrackingLabel(null);
    toast.push({ variant: "success", title: "Guía de rastreo guardada." });
  }

  async function markPersonalDelivery(label: LabelRecord) {
    try {
      const store = getLabelStore();
      const updated = await store.saveLabel({ ...label, carrier: PERSONAL_DELIVERY_CARRIER }, await store.getSettings());
      setTableLabels((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      toast.push({ variant: "success", title: "Marcado como entrega personal." });
    } catch (error) {
      console.error("No se pudo marcar la entrega personal", error);
      toast.push({ variant: "danger", title: "No se pudo marcar la entrega personal." });
    }
  }

  function sendTrackingByWhatsApp(label: LabelRecord) {
    const text = buildTrackingWhatsAppText(label);
    window.open(buildWhatsAppLink(label.recipient.phone, text), "_blank", "noopener,noreferrer");
  }

  useEffect(() => {
    getLabelStore()
      .listLabels()
      .then((loaded) => {
        setTableLabels(loaded);
        setLoadFailed(false);
      })
      .catch((error: unknown) => {
        console.error("No se pudieron cargar los rotulos", error);
        setLoadFailed(true);
        toast.push({ variant: "danger", title: "No se pudieron cargar los rótulos. Recarga la página." });
      });
    // toast cambia en cada render del proveedor; solo cargamos al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function duplicateLabel(id: string) {
    const store = getLabelStore();
    const draft = await store.duplicateLabel(id);
    if (!draft) {
      toast.push({ variant: "danger", title: "No se pudo duplicar la etiqueta." });
      return;
    }
    const duplicate = await store.saveLabel(draft, await store.getSettings());
    setTableLabels(await store.listLabels());
    toast.push({ variant: "success", title: `Etiqueta ${duplicate.orderNumber} duplicada.` });
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    await getLabelStore().deleteLabel(pendingDelete.id);
    setTableLabels((current) => current.filter((label) => label.id !== pendingDelete.id));
    toast.push({ variant: "success", title: "Etiqueta eliminada." });
    setDeleting(false);
    setPendingDelete(null);
  }

  async function downloadPdf(label: LabelRecord) {
    const settings = await getLabelStore().getSettings();
    const response = await fetch("/api/labels/pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label, settings }),
    });
    if (!response.ok) {
      toast.push({ variant: "danger", title: "No se pudo generar el PDF." });
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `rotulo-${label.orderNumber || "purpleshop"}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.push({ variant: "success", title: `PDF ${label.orderNumber} descargado.` });
  }

  const columns: DataTableColumn<LabelRecord>[] = [
    { key: "customer", header: "Cliente", render: (l) => l.recipient.fullName, sortValue: (l) => l.recipient.fullName },
    { key: "phone", header: "Teléfono", render: (l) => l.recipient.phone || "-", hideOnMobile: true },
    { key: "city", header: "Ciudad", render: (l) => l.recipient.city || "-", hideOnMobile: true },
    { key: "date", header: "Fecha", render: (l) => formatDate(l.date), sortValue: (l) => l.date },
    { key: "order", header: "Pedido", render: (l) => l.orderNumber },
    { key: "status", header: "Estado", render: (l) => <LabelStatusBadge status={l.status} /> },
    {
      key: "actions",
      header: "Acciones",
      align: "right",
      render: (label) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label={`Acciones para el rótulo ${label.orderNumber}`} size="sm">
              <MoreHorizontal className="size-4" aria-hidden="true" />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <a href={`/crear?id=${label.id}&print=1`}>
                <Printer className="size-4" aria-hidden="true" />
                Imprimir
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => downloadPdf(label)}>
              <Download className="size-4" aria-hidden="true" />
              Descargar PDF
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => duplicateLabel(label.id)}>
              <Copy className="size-4" aria-hidden="true" />
              Duplicar
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={`/crear?id=${label.id}`}>
                <Pencil className="size-4" aria-hidden="true" />
                Editar
              </a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setTrackingLabel(label)}>
              <Truck className="size-4" aria-hidden="true" />
              {label.trackingNumber ? "Editar guia" : "Agregar guia"}
            </DropdownMenuItem>
            {!label.trackingNumber && !isPersonalDelivery(label.carrier) ? (
              <DropdownMenuItem onSelect={() => markPersonalDelivery(label)}>
                <Handshake className="size-4" aria-hidden="true" />
                Marcar entrega personal
              </DropdownMenuItem>
            ) : null}
            {label.trackingNumber ? (
              <DropdownMenuItem onSelect={() => sendTrackingByWhatsApp(label)} disabled={!label.recipient.phone}>
                <MessageCircle className="size-4" aria-hidden="true" />
                Enviar guia por WhatsApp
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => setPendingDelete(label)}
              className="text-danger data-[highlighted]:bg-[var(--danger-soft)]"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Eliminar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        data={tableLabels}
        getRowId={(label) => label.id}
        mobileCard={(label) => (
          <>
            <div className="flex items-start justify-between gap-3 text-sm font-semibold">
              <span className="min-w-0 break-words">{label.recipient.fullName || "Sin nombre"}</span>
              <span className="-mr-1 -mt-1 shrink-0">{columns[columns.length - 1].render(label)}</span>
            </div>
            <div className="mt-0.5 text-xs text-foreground-muted">
              {[label.orderNumber, label.date, label.recipient.city].filter(Boolean).join(" · ")}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <LabelStatusBadge status={label.status} />
              {label.trackingNumber ? (
                <Badge variant="primary">Guía {label.trackingNumber}</Badge>
              ) : isPersonalDelivery(label.carrier) ? (
                <Badge variant="primary">Entrega personal</Badge>
              ) : (
                <Badge variant="warning">Sin guía</Badge>
              )}
            </div>
          </>
        )}
        searchPlaceholder="Buscar por número de pedido, cliente o teléfono"
        searchPredicate={(label, query) =>
          label.orderNumber.toLowerCase().includes(query) ||
          label.recipient.fullName.toLowerCase().includes(query) ||
          label.recipient.phone.toLowerCase().includes(query)
        }
        emptyTitle={loadFailed ? "No se pudieron cargar los rótulos" : "No hay rótulos todavía"}
        emptyDescription={
          loadFailed
            ? "Recarga la página. Si sigue igual, revisa la conexión o vuelve a iniciar sesión."
            : "Genera tu primer rótulo de envío para verlo en el historial."
        }
        emptyAction={
          loadFailed ? undefined : (
            <Button size="sm" asChild>
              <Link href="/crear">
                <Plus className="size-4" aria-hidden="true" />
                Crear rótulo
              </Link>
            </Button>
          )
        }
      />
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Eliminar rótulo"
        description={
          pendingDelete
            ? `Esta acción eliminará el rótulo ${pendingDelete.orderNumber} de forma permanente.`
            : undefined
        }
        confirmLabel="Eliminar"
        variant="danger"
        loading={deleting}
        onConfirm={confirmDelete}
      />
      <TrackingDialog
        label={trackingLabel}
        onOpenChange={(open) => !open && setTrackingLabel(null)}
        onSave={saveTracking}
      />
    </>
  );
}
