"use client";

import { useEffect, useState } from "react";
import { Calculator, ChevronDown, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { isAccessory } from "@/lib/accessories";
import { getBusinessStore } from "@/lib/business-store";
import { formatCop } from "@/lib/format";
import type { ProductCode } from "@/lib/business-types";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Button, IconButton } from "@/components/ui/button";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PricingCalculator } from "@/components/pricing-calculator";
import { AccessoryImport } from "@/components/accessory-import";
import { ProductCodeEditForm } from "@/components/product-code-edit-form";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/ui/toast";

export function ProductCodesTable() {
  const [products, setProducts] = useState<ProductCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<ProductCode | null>(null);
  const [creating, setCreating] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ProductCode | null>(null);
  const [working, setWorking] = useState(false);
  const [view, setView] = useState<"perfumes" | "accessories">("perfumes");
  const [showCalculator, setShowCalculator] = useState(false);
  const toast = useToast();

  const accessories = products.filter(isAccessory);
  const perfumes = products.filter((product) => !isAccessory(product));

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, []);

  async function refresh() {
    const items = await getBusinessStore().listProductCodes();
    setProducts(items);
  }

  function closeDrawer() {
    setEditing(null);
    setCreating(false);
  }

  function handleSaved(product: ProductCode) {
    refresh();
    closeDrawer();
    toast.push({ variant: "success", title: `${product.productName} guardado.` });
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    setWorking(true);
    try {
      await getBusinessStore().deleteProductCode(pendingDelete.id);
      await refresh();
      setPendingDelete(null);
      toast.push({ variant: "success", title: "Producto eliminado del catálogo." });
    } catch {
      toast.push({ variant: "danger", title: "No se pudo eliminar el producto." });
    } finally {
      setWorking(false);
    }
  }

  const columns: DataTableColumn<ProductCode>[] = [
    {
      key: "photo",
      header: "Foto",
      render: (product) =>
        product.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.imageUrl} alt={product.productName} className="size-10 rounded-md border border-border object-cover" />
        ) : (
          <div className="size-10 rounded-md border border-dashed border-border" aria-hidden="true" />
        ),
    },
    { key: "productName", header: "Producto", render: (p) => p.productName, sortValue: (p) => p.productName },
    { key: "code", header: "Código", render: (p) => p.code },
    { key: "category", header: "Categoría", render: (p) => p.category || "-", sortValue: (p) => p.category, hideOnMobile: true },
    { key: "unitPrice", header: "Precio", align: "right", render: (p) => formatCop(p.unitPrice), sortValue: (p) => p.unitPrice },
    {
      key: "actions",
      header: "Acciones",
      align: "right",
      render: (product) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label={`Acciones para ${product.productName}`} size="sm" onClick={(event) => event.stopPropagation()}>
              <MoreHorizontal className="size-4" aria-hidden="true" />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditing(product)}>
              <Pencil className="size-4" aria-hidden="true" />
              Editar
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-danger" onSelect={() => setPendingDelete(product)}>
              <Trash2 className="size-4" aria-hidden="true" />
              Eliminar del catalogo
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <>
      <div className="mb-3 mt-4 flex flex-wrap gap-2" role="group" aria-label="Tipo de catálogo">
        <Button size="sm" variant={view === "perfumes" ? "primary" : "secondary"} aria-pressed={view === "perfumes"} onClick={() => setView("perfumes")}>
          Perfumes ({perfumes.length})
        </Button>
        <Button size="sm" variant={view === "accessories" ? "primary" : "secondary"} aria-pressed={view === "accessories"} onClick={() => setView("accessories")}>
          Accesorios ({accessories.length})
        </Button>
        {view === "perfumes" ? (
          <Button size="sm" variant="secondary" className="sm:ml-auto" aria-expanded={showCalculator} onClick={() => setShowCalculator((open) => !open)}>
            <Calculator className="size-4" aria-hidden="true" />
            Calculadora de precios
            <ChevronDown className={`size-4 transition-transform ${showCalculator ? "rotate-180" : ""}`} aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      {view === "accessories" ? <AccessoryImport onImported={refresh} /> : null}
      {view === "perfumes" && showCalculator ? (
        <div className="mb-4">
          <PricingCalculator />
        </div>
      ) : null}
      <DataTable
        key={view}
        columns={view === "accessories" ? columns.filter((column) => column.key !== "photo") : columns}
        data={view === "accessories" ? accessories : perfumes}
        getRowId={(product) => product.id}
        loading={loading}
        onRowClick={setEditing}
        mobileCard={(product) => (
          <div className="flex items-start gap-3">
            {view === "perfumes" && product.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={product.imageUrl} alt="" className="size-12 shrink-0 rounded-md border border-border object-cover" />
            ) : null}
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-semibold">{product.productName}</p>
              <p className="mt-0.5 text-xs text-foreground-muted">
                {view === "perfumes" ? `${product.code} · ${product.category}` : product.code}
              </p>
              <p className="mt-1 text-sm font-semibold">{formatCop(product.unitPrice)}</p>
            </div>
            <span className="-mr-1 -mt-1 shrink-0">{columns[columns.length - 1].render(product)}</span>
          </div>
        )}
        pageSize={25}
        searchPlaceholder="Buscar por nombre, código o categoría"
        searchPredicate={(product, query) =>
          product.productName.toLowerCase().includes(query) ||
          product.code.toLowerCase().includes(query) ||
          product.category.toLowerCase().includes(query)
        }
        emptyTitle="No hay productos en el catálogo todavía"
        emptyAction={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden="true" />
            Agregar producto
          </Button>
        }
        toolbar={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden="true" />
            Agregar producto
          </Button>
        }
      />

      <Drawer open={editing !== null || creating} onOpenChange={(open) => !open && closeDrawer()}>
        <DrawerContent title={editing ? "Editar producto" : "Agregar producto"} description={editing?.productName}>
          <ProductCodeEditForm product={editing} onSaved={handleSaved} onCancel={closeDrawer} />
        </DrawerContent>
      </Drawer>

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Eliminar producto del catálogo"
        description={pendingDelete ? `Se eliminará "${pendingDelete.productName}" del catálogo. Los pedidos ya registrados con este producto no se ven afectados.` : undefined}
        confirmLabel="Eliminar"
        variant="danger"
        loading={working}
        onConfirm={handleDelete}
      />
    </>
  );
}
