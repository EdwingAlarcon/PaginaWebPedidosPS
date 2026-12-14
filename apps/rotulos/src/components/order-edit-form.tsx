"use client";

import { useEffect, useId, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { getBusinessStore } from "@/lib/business-store";
import { getInventoryStore } from "@/lib/inventory-store";
import { useCodeAutofill } from "@/lib/code-autofill";
import { ALL_CATEGORIES, catalogFilterOptions, matchesCategoryFilter } from "@/lib/catalog-filter";
import { CatalogCategorySelect } from "@/components/catalog-category-select";
import type { OrderDraft, OrderItem, OrderRecord, ProductCode } from "@/lib/business-types";
import type { Product } from "@/lib/inventory-types";
import {
  isBogotaLocation,
  isValidBogotaLocality,
  isValidBogotaNeighborhoodForLocality,
  validateDepartmentCity,
} from "@/lib/location";
import { normalizeOrderDraft } from "@/lib/normalize";
import { formatCop } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button, IconButton } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DatePicker } from "@/components/ui/date-picker";
import { FormField } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { LocationFields } from "@/components/location-fields";

type OrderEditValue = Pick<OrderDraft, "customer" | "orderDate" | "status" | "notes" | "discount" | "shippingCost"> & {
  items: OrderItem[];
  adjustmentReason: string;
};

const ADJUSTMENT_REASONS = [
  "Producto dañado",
  "Devolucion del cliente",
  "Error de digitacion",
  "Cambio solicitado por el cliente",
  "Otro",
];

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toUpperCase();
}

function uniqueProductNameOptions(products: Product[], productCodes: ProductCode[]): string[] {
  const byName = new Map<string, string>();
  for (const product of products) {
    const key = normalizeName(product.name);
    if (key) byName.set(key, product.name);
  }
  for (const code of productCodes) {
    const key = normalizeName(code.productName);
    if (key && !byName.has(key)) byName.set(key, code.productName);
  }
  return [...byName.values()].sort((a, b) => a.localeCompare(b, "es"));
}

function createEditableOrderItem(): OrderItem {
  return {
    id: crypto.randomUUID(),
    productId: null,
    productCode: "",
    productName: "",
    category: "",
    quantity: 1,
    unitPrice: 0,
    total: 0,
  };
}

type OrderEditFormProps = {
  order: OrderRecord;
  onSaved: (order: OrderRecord) => void;
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
};

function orderToFormValue(order: OrderRecord): OrderEditValue {
  return {
    customer: {
      fullName: order.customer.fullName,
      phone: order.customer.phone,
      email: order.customer.email,
      department: order.customer.department,
      city: order.customer.city,
      locality: order.customer.locality ?? "",
      address: order.customer.address,
      neighborhood: order.customer.neighborhood,
    },
    orderDate: order.orderDate,
    status: order.status,
    notes: order.notes,
    discount: order.discount,
    shippingCost: order.shippingCost,
    items: order.items,
    adjustmentReason: "",
  };
}

function itemsChanged(current: OrderItem[], initial: OrderItem[]): boolean {
  return JSON.stringify(current.map(itemComparable)) !== JSON.stringify(initial.map(itemComparable));
}

function itemComparable(item: OrderItem) {
  return {
    id: item.id,
    productCode: item.productCode,
    productName: item.productName,
    category: item.category,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
  };
}

function moneyFieldsChanged(value: OrderEditValue, initialValue: OrderEditValue): boolean {
  return (
    itemsChanged(value.items, initialValue.items) ||
    value.discount !== initialValue.discount ||
    value.shippingCost !== initialValue.shippingCost
  );
}

function validateOrder(value: OrderEditValue, initialValue: OrderEditValue, order: OrderRecord): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!value.customer.fullName.trim()) errors.customer = "El nombre del cliente es obligatorio.";
  if (!value.orderDate.trim()) errors.orderDate = "La fecha es obligatoria.";
  if (value.discount < 0) errors.discount = "El descuento no puede ser negativo.";
  if (value.shippingCost < 0) errors.shippingCost = "El envío no puede ser negativo.";
  if (value.items.length === 0 && value.status !== "cancelled") errors.items = "Un pedido activo debe conservar al menos una linea.";
  value.items.forEach((item, index) => {
    if (!item.productName.trim()) errors[`items.${index}.productName`] = "El producto es obligatorio.";
    if (item.quantity <= 0) errors[`items.${index}.quantity`] = "La cantidad debe ser mayor a cero.";
    if (item.unitPrice < 0) errors[`items.${index}.unitPrice`] = "El precio no puede ser negativo.";
  });
  const touchesMoney = moneyFieldsChanged(value, initialValue);
  const reasonRequired = touchesMoney && (itemsChanged(value.items, initialValue.items) || order.status === "completed");
  if (reasonRequired && !value.adjustmentReason.trim()) {
    errors.adjustmentReason = "Selecciona el motivo del ajuste.";
  }

  const locationError = validateDepartmentCity(value.customer);
  if (locationError === "department") errors["customer.department"] = "Selecciona un departamento válido.";
  if (locationError === "city") errors["customer.city"] = "Selecciona una ciudad que pertenezca al departamento.";
  if (isBogotaLocation(value.customer) && value.customer.locality && !isValidBogotaLocality(value.customer.locality)) {
    errors["customer.locality"] = "Selecciona una localidad válida de Bogotá.";
  }
  if (
    isBogotaLocation(value.customer) &&
    value.customer.locality &&
    value.customer.neighborhood &&
    !isValidBogotaNeighborhoodForLocality(value.customer.locality, value.customer.neighborhood)
  ) {
    errors["customer.neighborhood"] = "Selecciona un barrio que pertenezca a la localidad.";
  }
  return errors;
}

export function OrderEditForm({ order, onSaved, onCancel, onDirtyChange }: OrderEditFormProps) {
  const initialValue = useMemo(() => orderToFormValue(order), [order]);
  const [value, setValue] = useState<OrderEditValue>(initialValue);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCodes, setProductCodes] = useState<ProductCode[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<{ tone: "success" | "danger"; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState(ALL_CATEGORIES);
  const productListId = useId();
  const codeListId = useId();
  const dirty = JSON.stringify(value) !== JSON.stringify(initialValue);
  const changedItems = itemsChanged(value.items, initialValue.items);
  const reasonRequired = moneyFieldsChanged(value, initialValue) && (changedItems || order.status === "completed");
  const subtotal = value.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const total = Math.max(0, subtotal - value.discount + value.shippingCost);
  const categoryOptions = useMemo(
    () => catalogFilterOptions([...productCodes.map((code) => code.category), ...products.map((product) => product.category)]),
    [productCodes, products],
  );
  const filteredProductCodes = useMemo(
    () => productCodes.filter((code) => matchesCategoryFilter(code.category, categoryFilter)),
    [productCodes, categoryFilter],
  );
  const filteredProducts = useMemo(
    () => products.filter((product) => matchesCategoryFilter(product.category, categoryFilter)),
    [products, categoryFilter],
  );
  const productNameOptions = useMemo(
    () => uniqueProductNameOptions(filteredProducts, filteredProductCodes),
    [filteredProducts, filteredProductCodes],
  );

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    getBusinessStore().listProductCodes().then(setProductCodes).catch(() => setProductCodes([]));
    getInventoryStore().listProducts().then(setProducts).catch(() => setProducts([]));
  }, []);

  function setCustomerField(field: keyof OrderEditValue["customer"], nextValue: string) {
    setValue((current) => ({ ...current, customer: { ...current.customer, [field]: nextValue } }));
  }

  function setItem(index: number, field: keyof OrderItem, nextValue: string | number) {
    setValue((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) =>
        itemIndex === index
          ? { ...item, [field]: nextValue, total: field === "quantity" ? Number(nextValue) * item.unitPrice : field === "unitPrice" ? item.quantity * Number(nextValue) : item.total }
          : item,
      ),
    }));
  }

  function handleProductNameChange(index: number, name: string) {
    const productMatch = products.find((product) => normalizeName(product.name) === normalizeName(name));
    const catalogMatch = productCodes.find((code) => normalizeName(code.productName) === normalizeName(name));
    setValue((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) =>
        itemIndex === index
          ? {
              ...item,
              productId: productMatch?.id ?? (catalogMatch ? null : item.productId ?? null),
              productName: name,
              productCode: productMatch?.sku ?? catalogMatch?.code ?? item.productCode,
              category: productMatch?.category ?? catalogMatch?.category ?? item.category,
              unitPrice: productMatch?.unitPrice ?? catalogMatch?.unitPrice ?? item.unitPrice,
              total: item.quantity * (productMatch?.unitPrice ?? catalogMatch?.unitPrice ?? item.unitPrice),
            }
          : item,
      ),
    }));
  }

  function fillFromCode(index: number, code: string) {
    const key = code.trim().toUpperCase();
    if (!key) return;
    const productMatch = products.find((product) => product.sku.trim().toUpperCase() === key);
    const catalogMatch = productCodes.find((entry) => entry.code.trim().toUpperCase() === key);
    if (!productMatch && !catalogMatch) return;
    setValue((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) =>
        itemIndex === index
          ? {
              ...item,
              productId: productMatch?.id ?? (catalogMatch ? null : item.productId ?? null),
              productName: productMatch?.name ?? catalogMatch?.productName ?? item.productName,
              category: productMatch?.category ?? catalogMatch?.category ?? item.category,
              unitPrice: productMatch?.unitPrice ?? catalogMatch?.unitPrice ?? item.unitPrice,
              total: item.quantity * (productMatch?.unitPrice ?? catalogMatch?.unitPrice ?? item.unitPrice),
            }
          : item,
      ),
    }));
  }

  const codeFieldProps = useCodeAutofill((index, code) => setItem(index, "productCode", code), fillFromCode);

  function addItem() {
    setValue((current) => ({ ...current, items: [...current.items, createEditableOrderItem()] }));
  }

  function removeItem(index: number) {
    setValue((current) => ({ ...current, items: current.items.filter((_, itemIndex) => itemIndex !== index) }));
  }

  function cancel() {
    if (dirty && !window.confirm("Hay cambios sin guardar. ¿Quieres cerrar sin guardar?")) return;
    onCancel();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const nextErrors = validateOrder(value, initialValue, order);
    setErrors(nextErrors);
    setStatus(null);
    if (Object.keys(nextErrors).length > 0) return;
    if (changedItems && order.status === "completed" && !window.confirm("Este pedido esta completado. ¿Quieres guardar el ajuste de todas formas?")) return;

    const touchesMoney = moneyFieldsChanged(value, initialValue);

    setSaving(true);
    try {
      const normalized = normalizeOrderDraft({ ...value, items: value.items });
      const normalizedItems = normalized.items.map((item, index) => ({
        ...value.items[index],
        ...item,
        total: item.quantity * item.unitPrice,
      }));
      const saved = await getBusinessStore().updateOrder(order.id, {
        customer: normalized.customer,
        orderDate: normalized.orderDate,
        status: normalized.status,
        notes: normalized.notes,
        discount: normalized.discount,
        shippingCost: normalized.shippingCost,
        ...(changedItems ? { items: normalizedItems } : {}),
        ...(touchesMoney ? { adjustmentReason: value.adjustmentReason } : {}),
      });
      setStatus({ tone: "success", message: "Pedido actualizado." });
      onSaved(saved);
    } catch (err) {
      const reasonRequired =
        typeof err === "object" && err !== null && "message" in err &&
        String((err as { message?: unknown }).message).includes("adjustment_reason_required");
      if (reasonRequired) {
        setErrors((current) => ({ ...current, adjustmentReason: "Selecciona el motivo del ajuste." }));
        setStatus({ tone: "danger", message: "Este pedido ya está pagado por completo. Selecciona el motivo del ajuste para guardarlo." });
      } else {
        setStatus({ tone: "danger", message: "No se pudo actualizar el pedido. Intenta de nuevo." });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {status ? <Alert variant={status.tone}>{status.message}</Alert> : null}
      {changedItems ? (
        <Alert variant="warning">
          Este ajuste cambia el pedido como documento comercial. Si las líneas están vinculadas a
          un producto de Inventario, el cambio de cantidad genera un movimiento de stock
          automatico.
        </Alert>
      ) : null}

      <Card className="shadow-none">
        <CardTitle>Cliente</CardTitle>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <FormField label="Nombre" required error={errors.customer} className="sm:col-span-2">
            <Input value={value.customer.fullName} onChange={(event) => setCustomerField("fullName", event.target.value)} />
          </FormField>
          <FormField label="Teléfono">
            <Input value={value.customer.phone} onChange={(event) => setCustomerField("phone", event.target.value)} />
          </FormField>
          <FormField label="Email">
            <Input type="email" value={value.customer.email} onChange={(event) => setCustomerField("email", event.target.value)} />
          </FormField>
          <LocationFields
            value={value.customer}
            onChange={(customer) =>
              setValue((current) => ({
                ...current,
                customer: typeof customer === "function" ? customer(current.customer) : customer,
              }))
            }
            errors={errors}
            prefix="customer"
            addressLabel="Dirección"
            addressAsTextarea
            addressRows={2}
            includeNeighborhood
            required={false}
          />
        </div>
      </Card>

      <Card className="shadow-none">
        <CardTitle>Pedido</CardTitle>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <FormField label="Fecha" required error={errors.orderDate}>
            <DatePicker value={value.orderDate} onChange={(event) => setValue((current) => ({ ...current, orderDate: event.target.value }))} />
          </FormField>
          <FormField label="Estado" hint={order.status === "completed" ? undefined : "Para completar el pedido usa «Marcar completado» en el detalle: ahí también se registra el pago."}>
            <Select value={value.status} onChange={(event) => setValue((current) => ({ ...current, status: event.target.value as OrderRecord["status"] }))}>
              <option value="pending">Pendiente</option>
              {order.status === "completed" ? <option value="completed">Completado</option> : null}
              <option value="cancelled">Cancelado</option>
            </Select>
          </FormField>
          <FormField label="Descuento" error={errors.discount}>
            <CurrencyInput value={value.discount} onValueChange={(discount) => setValue((current) => ({ ...current, discount }))} />
          </FormField>
          <FormField label="Envio" error={errors.shippingCost}>
            <CurrencyInput value={value.shippingCost} onValueChange={(shippingCost) => setValue((current) => ({ ...current, shippingCost }))} />
          </FormField>
          <FormField label="Notas" className="sm:col-span-2">
            <Textarea value={value.notes} rows={4} onChange={(event) => setValue((current) => ({ ...current, notes: event.target.value }))} />
          </FormField>
        </div>
      </Card>

      <Card className="shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Productos</CardTitle>
          <CatalogCategorySelect value={categoryFilter} options={categoryOptions} onChange={setCategoryFilter} />
        </div>
        {errors.items ? <p className="mt-2 text-xs font-medium text-danger">{errors.items}</p> : null}
        <datalist id={codeListId}>
          {filteredProductCodes.map((entry) => (
            <option key={entry.code} value={entry.code} label={entry.productName} />
          ))}
        </datalist>
        <div className="mt-4 flex flex-col gap-3">
          {value.items.map((item, index) => (
            <div key={item.id} className="grid grid-cols-2 gap-3 rounded-md border border-border p-3 sm:grid-cols-6 sm:items-end">
              <FormField label="Codigo" className="sm:col-span-1">
                <Input
                  list={codeListId}
                  value={item.productCode}
                  {...codeFieldProps(index)}
                />
              </FormField>
              <FormField label="Producto" error={errors[`items.${index}.productName`]} className="col-span-2 sm:col-span-2">
                <Input
                  list={productListId}
                  value={item.productName}
                  onChange={(event) => handleProductNameChange(index, event.target.value)}
                />
              </FormField>
              <FormField label="Cantidad" error={errors[`items.${index}.quantity`]} className="sm:col-span-1">
                <Input
                  type="number"
                  min={0}
                  value={item.quantity}
                  onChange={(event) => setItem(index, "quantity", Number(event.target.value))}
                />
              </FormField>
              <FormField label="Precio" error={errors[`items.${index}.unitPrice`]} className="sm:col-span-1">
                <CurrencyInput value={item.unitPrice} onValueChange={(unitPrice) => setItem(index, "unitPrice", unitPrice)} />
              </FormField>
              <div className="flex items-end justify-between gap-2 sm:col-span-1">
                <span className="text-sm font-medium text-foreground">{formatCop(item.quantity * item.unitPrice)}</span>
                <IconButton type="button" label="Eliminar linea" variant="ghost" onClick={() => removeItem(index)}>
                  <Trash2 className="size-4" aria-hidden="true" />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
        <datalist id={productListId}>
          {productNameOptions.map((productName) => (
            <option key={productName} value={productName} />
          ))}
        </datalist>
        <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={addItem}>
          <Plus className="size-4" aria-hidden="true" />
          Agregar producto
        </Button>
        <FormField label="Motivo del ajuste" required={reasonRequired} error={errors.adjustmentReason} className="mt-4">
          <Select value={value.adjustmentReason} onChange={(event) => setValue((current) => ({ ...current, adjustmentReason: event.target.value }))}>
            <option value="">Selecciona un motivo si cambias productos o precios</option>
            {ADJUSTMENT_REASONS.map((reason) => (
              <option key={reason} value={reason}>{reason}</option>
            ))}
          </Select>
        </FormField>
      </Card>

      <Card className="shadow-none">
        <CardTitle>Totales</CardTitle>
        <dl className="mt-4 flex flex-col gap-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-foreground-muted">Subtotal</dt>
            <dd className="text-foreground">{formatCop(subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-foreground-muted">Descuento</dt>
            <dd className="text-foreground">-{formatCop(value.discount)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-foreground-muted">Envio</dt>
            <dd className="text-foreground">{formatCop(value.shippingCost)}</dd>
          </div>
          <div className="mt-2 flex justify-between border-t border-border pt-2 text-base font-semibold">
            <dt>Total</dt>
            <dd>{formatCop(total)}</dd>
          </div>
        </dl>
      </Card>

      <div className="sticky bottom-0 -mx-5 mt-2 flex justify-end gap-2 border-t border-border bg-surface px-5 py-4">
        <Button type="button" variant="secondary" onClick={cancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={saving} disabled={!dirty}>
          Guardar cambios
        </Button>
      </div>
    </form>
  );
}
