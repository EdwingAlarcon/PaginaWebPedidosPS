"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import { useEffect, useId, useMemo, useState } from "react";
import { ClipboardCheck, FilePlus2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { createBlankOrderDraft, getBusinessStore } from "@/lib/business-store";
import { getInventoryStore } from "@/lib/inventory-store";
import { ACCESSORY_CATEGORY, isAccessory } from "@/lib/accessories";
import { CodeListImport, type CodeListLine } from "@/components/code-list-import";
import { ProductSearchInput, type ProductOption } from "@/components/product-search-input";
import { useCodeAutofill } from "@/lib/code-autofill";
import { ALL_CATEGORIES, catalogFilterOptions, matchesCategoryFilter } from "@/lib/catalog-filter";
import { CatalogCategorySelect } from "@/components/catalog-category-select";
import { PAYMENT_METHODS } from "@/lib/business-types";
import type { Customer, OrderDraft, OrderRecord, PaymentMethod, ProductCode } from "@/lib/business-types";
import { PAYMENT_METHOD_LABELS } from "@/lib/payments";
import type { Product } from "@/lib/inventory-types";
import { Card, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DatePicker } from "@/components/ui/date-picker";
import { Button, IconButton } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { LocationFields } from "@/components/location-fields";
import { isBogotaLocation, isValidBogotaLocality, isValidBogotaNeighborhoodForLocality, validateDepartmentCity } from "@/lib/location";

// Sin tildes: "MARIA" y "MARÍA" son el mismo nombre al buscar un cliente.
function normalizeName(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toUpperCase();
}

function customerCompleteness(customer: Customer): number {
  return [
    customer.phone,
    customer.email,
    customer.department,
    customer.city,
    customer.locality,
    customer.address,
    customer.neighborhood,
  ].filter((value) => String(value ?? "").trim()).length;
}

function betterCustomerOption(current: Customer, candidate: Customer): Customer {
  const currentScore = customerCompleteness(current);
  const candidateScore = customerCompleteness(candidate);
  if (candidateScore !== currentScore) return candidateScore > currentScore ? candidate : current;
  return candidate.updatedAt.localeCompare(current.updatedAt) > 0 ? candidate : current;
}

function uniqueCustomerOptions(customers: Customer[]): Customer[] {
  const byName = new Map<string, Customer>();
  for (const customer of customers) {
    const key = normalizeName(customer.fullName);
    if (!key) continue;
    const existing = byName.get(key);
    byName.set(key, existing ? betterCustomerOption(existing, customer) : customer);
  }
  return [...byName.values()].sort((a, b) => a.fullName.localeCompare(b.fullName, "es"));
}

export function OrderForm() {
  const [draft, setDraft] = useState<OrderDraft>(() => createBlankOrderDraft());
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCodes, setProductCodes] = useState<ProductCode[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<{ tone: "success" | "danger"; message: string } | null>(null);
  const [savedOrder, setSavedOrder] = useState<OrderRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [initialPayment, setInitialPayment] = useState(0);
  const [initialPaymentMethod, setInitialPaymentMethod] = useState<PaymentMethod>("efectivo");
  const [categoryFilter, setCategoryFilter] = useState(ALL_CATEGORIES);
  const [editingClient, setEditingClient] = useState(false);
  const customerListId = useId();

  useEffect(() => {
    getBusinessStore().listCustomers().then(setCustomers).catch(() => setCustomers([]));
    getBusinessStore().listProductCodes().then((codes) => {
      setProductCodes(codes);
      // Casi todos los pedidos son de accesorios; el selector permite cambiarlo.
      if (codes.some(isAccessory)) setCategoryFilter(ACCESSORY_CATEGORY);
    }).catch(() => setProductCodes([]));
    getInventoryStore().listProducts().then(setProducts).catch(() => setProducts([]));
  }, []);

  const subtotal = useMemo(
    () => draft.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0),
    [draft.items],
  );
  const total = Math.max(0, subtotal - draft.discount + draft.shippingCost);
  const customerOptions = useMemo(() => uniqueCustomerOptions(customers), [customers]);
  const registeredCustomer = customerOptions.find(
    (customer) => normalizeName(customer.fullName) === normalizeName(draft.customer.fullName),
  );
  const registeredCustomerHint = registeredCustomer
    ? registeredCustomer.phone
      ? "Cliente registrado: sus datos se cargaron automáticamente."
      : "Cliente registrado sin teléfono. Si lo agregas aquí, queda guardado en su ficha."
    : undefined;
  // Con la ficha completa basta un resumen. Se mira lo guardado, no lo que se esta
  // escribiendo, para que los campos no desaparezcan a medio llenar.
  const collapseClient =
    !editingClient &&
    Boolean(registeredCustomer?.phone && registeredCustomer.city && registeredCustomer.address) &&
    !Object.keys(errors).some((key) => key.startsWith("customer."));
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
  const productOptions = useMemo<ProductOption[]>(
    () => [
      ...filteredProducts.map((product) => ({ key: product.id, code: product.sku, name: product.name, unitPrice: product.unitPrice })),
      ...filteredProductCodes.map((entry) => ({ key: entry.id, code: entry.code, name: entry.productName, unitPrice: entry.unitPrice })),
    ],
    [filteredProducts, filteredProductCodes],
  );

  function setCustomerField(field: keyof OrderDraft["customer"], value: string) {
    setDraft((current) => ({ ...current, customer: { ...current.customer, [field]: value } }));
  }

  // Al seguir escribiendo despues de una coincidencia ("MARIA" -> "MARIA GOMEZ")
  // hay que retirar los datos autocargados: guardarlos con el telefono de otra
  // persona renombraria su ficha.
  function handleCustomerNameChange(value: string) {
    const findByName = (name: string) => customerOptions.find((customer) => normalizeName(customer.fullName) === normalizeName(name));
    const match = findByName(value);
    setDraft((current) => {
      const previous = findByName(current.customer.fullName);
      const typed = { ...current, customer: { ...current.customer, fullName: value } };
      // Misma ficha que antes: no rellenar de nuevo (borraria espacios y correcciones).
      if (match && match.id === previous?.id) return typed;
      if (match) {
        return {
          ...current,
          customer: {
            fullName: match.fullName,
            phone: match.phone,
            email: match.email,
            department: match.department,
            city: match.city,
            locality: match.locality ?? "",
            address: match.address,
            neighborhood: match.neighborhood,
          },
        };
      }
      if (!previous) return typed;
      const customer = { ...typed.customer };
      for (const field of ["phone", "email", "department", "city", "locality", "address", "neighborhood"] as const) {
        if ((customer[field] ?? "") === (previous[field] ?? "")) customer[field] = "";
      }
      return { ...typed, customer };
    });
  }

  function setItem(index: number, field: keyof OrderDraft["items"][number], value: string | number) {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) => (itemIndex === index ? { ...item, [field]: value } : item)),
    }));
  }

  function handleProductNameChange(index: number, name: string) {
    setItem(index, "productName", name);
    const productMatch = products.find((product) => normalizeName(product.name) === normalizeName(name));
    const catalogMatch = productCodes.find((code) => normalizeName(code.productName) === normalizeName(name));
    setDraft((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) =>
        itemIndex === index
          ? {
              ...item,
              productId: productMatch?.id ?? null,
              productCode: productMatch?.sku ?? catalogMatch?.code ?? item.productCode,
              category: productMatch?.category ?? catalogMatch?.category ?? item.category,
              unitPrice: productMatch?.unitPrice ?? catalogMatch?.unitPrice ?? item.unitPrice,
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
    setDraft((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) =>
        itemIndex === index
          ? {
              ...item,
              productId: productMatch?.id ?? null,
              productName: productMatch?.name ?? catalogMatch?.productName ?? item.productName,
              category: productMatch?.category ?? catalogMatch?.category ?? item.category,
              unitPrice: productMatch?.unitPrice ?? catalogMatch?.unitPrice ?? item.unitPrice,
            }
          : item,
      ),
    }));
  }

  // Por codigo: elegir por nombre tomaba el primero cuando habia dos iguales.
  function selectProduct(index: number, option: ProductOption) {
    if (!option.code) return handleProductNameChange(index, option.name);
    setItem(index, "productCode", option.code);
    fillFromCode(index, option.code);
  }

  function isKnownCode(code: string): boolean {
    const key = code.trim().toUpperCase();
    return productCodes.some((entry) => entry.code.trim().toUpperCase() === key) || products.some((product) => product.sku.trim().toUpperCase() === key);
  }

  const codeFieldProps = useCodeAutofill((index, code) => setItem(index, "productCode", code), fillFromCode);

  function addCodeList(lines: CodeListLine[]) {
    setDraft((current) => ({
      ...current,
      items: [
        ...current.items.filter((item) => item.productName.trim() || item.productCode.trim()),
        ...lines.map(({ product, quantity }) => ({
          productId: null,
          productCode: product.code,
          productName: product.productName,
          category: product.category,
          quantity,
          unitPrice: product.unitPrice,
        })),
      ],
    }));
  }

  function addItem() {
    setDraft((current) => ({
      ...current,
      items: [...current.items, { productId: null, productCode: "", productName: "", category: "", quantity: 1, unitPrice: 0 }],
    }));
  }

  function removeItem(index: number) {
    setDraft((current) => ({ ...current, items: current.items.filter((_, itemIndex) => itemIndex !== index) }));
  }

  async function saveOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setStatus(null);
    setSavedOrder(null);

    const nextErrors: Record<string, string> = {};
    if (!draft.customer.fullName.trim()) nextErrors.customer = "El nombre del cliente es obligatorio.";
    const itemsWithName = draft.items.filter((item) => item.productName.trim());
    if (itemsWithName.length === 0) {
      nextErrors.items = "Agrega al menos un producto.";
    } else if (draft.items.some((item) => item.productCode.trim() && !item.productName.trim())) {
      // Antes esas lineas se descartaban al guardar sin avisar.
      nextErrors.items = "Hay un código sin producto. Complétalo o quita la línea.";
    } else if (itemsWithName.some((item) => !Number.isFinite(item.quantity) || item.quantity <= 0)) {
      nextErrors.items = "La cantidad de cada producto debe ser mayor a cero.";
    }
    const locationError = validateDepartmentCity(draft.customer);
    if (locationError === "department") nextErrors["customer.department"] = "Selecciona un departamento válido.";
    if (locationError === "city") nextErrors["customer.city"] = "Selecciona una ciudad que pertenezca al departamento.";
    if (isBogotaLocation(draft.customer) && !draft.customer.locality?.trim()) {
      nextErrors["customer.locality"] = "Selecciona la localidad.";
    }
    if (isBogotaLocation(draft.customer) && draft.customer.locality && !isValidBogotaLocality(draft.customer.locality)) {
      nextErrors["customer.locality"] = "Selecciona una localidad válida de Bogotá.";
    }
    if (isBogotaLocation(draft.customer) && draft.customer.locality && draft.customer.neighborhood && !isValidBogotaNeighborhoodForLocality(draft.customer.locality, draft.customer.neighborhood)) {
      nextErrors["customer.neighborhood"] = "Selecciona un barrio que pertenezca a la localidad.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const saved = await getBusinessStore().saveOrder({
        ...draft,
        items: draft.items.filter((item) => item.productName.trim()),
      });
      let paymentWarning = "";
      if (initialPayment > 0) {
        try {
          await getBusinessStore().addPayment(saved.id, {
            amount: Math.min(initialPayment, saved.total),
            method: initialPaymentMethod,
            paidAt: draft.orderDate,
            note: "PAGO INICIAL",
          });
        } catch {
          paymentWarning = " El pedido se guardó, pero no se pudo registrar el pago inicial (revisa la migración de pagos).";
        }
      }
      setDraft(createBlankOrderDraft());
      setEditingClient(false);
      setInitialPayment(0);
      getBusinessStore().listProductCodes().then(setProductCodes).catch(() => undefined);
      getInventoryStore().listProducts().then(setProducts).catch(() => undefined);
      setStatus({
        tone: "success",
        message: `Pedido guardado para ${saved.customer.fullName}. Total $${Math.round(saved.total).toLocaleString("es-CO")}.${paymentWarning}`,
      });
      setSavedOrder(saved);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setStatus({
        tone: "danger",
        message: message.includes("stock_insuficiente")
          ? "No hay stock suficiente para uno o más productos. Revisa Inventario."
          : "No se pudo guardar el pedido. Intenta de nuevo.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={saveOrder} className="grid gap-5 lg:grid-cols-[1fr_320px] lg:items-start">
      <div className="flex flex-col gap-5">
        {status ? <Alert variant={status.tone}>{status.message}</Alert> : null}
        {savedOrder ? (
          <Card>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Siguiente paso</CardTitle>
                <p className="mt-1 text-sm text-foreground-muted">
                  {savedOrder.customer.fullName} quedó listo para rotular o enviar a despacho.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" asChild>
                  <Link href={`/crear?fromOrderId=${savedOrder.id}`}>
                    <FilePlus2 className="size-4" aria-hidden="true" />
                    Generar rótulo
                  </Link>
                </Button>
                <Button type="button" size="sm" variant="secondary" asChild>
                  <Link href="/despacho">
                    <ClipboardCheck className="size-4" aria-hidden="true" />
                    Ver despacho
                  </Link>
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setSavedOrder(null)}>
                  <RotateCcw className="size-4" aria-hidden="true" />
                  Crear otro
                </Button>
              </div>
            </div>
          </Card>
        ) : null}

        <Card>
          <CardTitle>Cliente</CardTitle>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <FormField label="Nombre" required error={errors.customer} hint={registeredCustomerHint} className="sm:col-span-2">
              <Input
                list={customerListId}
                value={draft.customer.fullName}
                onChange={(event) => handleCustomerNameChange(event.target.value)}
                placeholder="Busca o escribe un cliente nuevo"
              />
              <datalist id={customerListId}>
                {customerOptions.map((customer) => (
                  <option key={customer.id} value={customer.fullName} />
                ))}
              </datalist>
            </FormField>
            {collapseClient ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface-muted px-3 py-2 text-sm sm:col-span-2">
                <span className="text-foreground">
                  {[draft.customer.phone, draft.customer.city, draft.customer.address].filter(Boolean).join(" · ")}
                </span>
                <Button type="button" variant="secondary" size="sm" onClick={() => setEditingClient(true)}>
                  Editar datos
                </Button>
              </div>
            ) : (
              <>
            <FormField label="Teléfono">
              <Input value={draft.customer.phone} onChange={(event) => setCustomerField("phone", event.target.value)} />
            </FormField>
            <FormField label="Email">
              <Input
                type="email"
                value={draft.customer.email}
                onChange={(event) => setCustomerField("email", event.target.value)}
              />
            </FormField>
            <LocationFields
              value={draft.customer}
              onChange={(customer) =>
                setDraft((current) => ({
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
            />
              </>
            )}
          </div>
        </Card>

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>Productos</CardTitle>
            <CatalogCategorySelect value={categoryFilter} options={categoryOptions} onChange={setCategoryFilter} />
          </div>
          {errors.items ? (
            <p className="mt-2 text-xs font-medium text-danger" role="alert">
              {errors.items}
            </p>
          ) : null}


          <div className="mt-4 flex flex-col gap-3">
            {draft.items.map((item, index) => (
              <div
                key={index}
                className="grid grid-cols-2 gap-3 rounded-md border border-border p-3 sm:grid-cols-6 sm:items-end"
              >
                <FormField
                  label="Código"
                  className="sm:col-span-1"
                  hint={item.productCode && !item.productName && !isKnownCode(item.productCode) ? "No está en el catálogo" : undefined}
                >
                  <Input
                    value={item.productCode}
                    {...codeFieldProps(index)}
                  />
                </FormField>
                <FormField label="Producto" className="col-span-2 sm:col-span-2">
                  <ProductSearchInput
                    value={item.productName}
                    options={productOptions}
                    onChange={(name) => handleProductNameChange(index, name)}
                    onSelect={(option) => selectProduct(index, option)}
                  />
                </FormField>
                <FormField
                  label="Cantidad"
                  className="sm:col-span-1"
                  hint={item.productId ? `Stock disponible: ${products.find((product) => product.id === item.productId)?.currentStock ?? 0}` : undefined}
                >
                  <Input
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(event) => setItem(index, "quantity", Number(event.target.value))}
                  />
                </FormField>
                <FormField label="Precio" className="sm:col-span-1">
                  <CurrencyInput
                    value={item.unitPrice}
                    onValueChange={(value) => setItem(index, "unitPrice", value)}
                  />
                </FormField>
                <div className="flex items-end justify-end sm:col-span-1">
                  <IconButton
                    type="button"
                    label="Quitar producto"
                    variant="ghost"
                    onClick={() => removeItem(index)}
                    disabled={draft.items.length === 1}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </IconButton>
                </div>
              </div>
            ))}
          </div>

          <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={addItem}>
            <Plus className="size-4" aria-hidden="true" />
            Agregar producto
          </Button>
          <CodeListImport products={productCodes} onAdd={addCodeList} />
        </Card>

        <Card>
          <CardTitle>Notas y envío</CardTitle>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <FormField label="Fecha del pedido">
              <DatePicker
                value={draft.orderDate}
                onChange={(event) => setDraft((current) => ({ ...current, orderDate: event.target.value }))}
              />
            </FormField>
            <FormField label="Notas" className="sm:row-span-2">
              <Textarea
                value={draft.notes}
                onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))}
                rows={4}
              />
            </FormField>
            <FormField label="Descuento">
              <CurrencyInput
                value={draft.discount}
                onValueChange={(value) => setDraft((current) => ({ ...current, discount: value }))}
              />
            </FormField>
            <FormField label="Envío">
              <CurrencyInput
                value={draft.shippingCost}
                onValueChange={(value) => setDraft((current) => ({ ...current, shippingCost: value }))}
              />
            </FormField>
          </div>
        </Card>

        <Card>
          <CardTitle>Pago inicial (opcional)</CardTitle>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <FormField label="Abono recibido" hint={total > 0 ? `Saldo: $${Math.max(0, Math.round(total - initialPayment)).toLocaleString("es-CO")}` : undefined}>
              <CurrencyInput value={initialPayment} onValueChange={setInitialPayment} />
            </FormField>
            <FormField label="Método de pago">
              <Select value={initialPaymentMethod} onChange={(event) => setInitialPaymentMethod(event.target.value as PaymentMethod)}>
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {PAYMENT_METHOD_LABELS[method]}
                  </option>
                ))}
              </Select>
            </FormField>
            <div className="sm:col-span-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setInitialPayment(total)} disabled={total <= 0}>
                Pagado completo
              </Button>
            </div>
          </div>
        </Card>
      </div>

      <aside className="lg:sticky lg:top-6">
        <Card>
          <CardTitle>Resumen</CardTitle>
          <dl className="mt-4 flex flex-col gap-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-foreground-muted">Subtotal</dt>
              <dd className="text-foreground">${Math.round(subtotal).toLocaleString("es-CO")}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-foreground-muted">Descuento</dt>
              <dd className="text-foreground">-${Math.round(draft.discount).toLocaleString("es-CO")}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-foreground-muted">Envío</dt>
              <dd className="text-foreground">${Math.round(draft.shippingCost).toLocaleString("es-CO")}</dd>
            </div>
            <div className="mt-2 flex justify-between border-t border-border pt-2 text-base font-semibold">
              <dt>Total</dt>
              <dd>${Math.round(total).toLocaleString("es-CO")}</dd>
            </div>
          </dl>
          <Button type="submit" className="mt-5 w-full" loading={saving}>
            Guardar pedido
          </Button>
        </Card>
      </aside>
    </form>
  );
}
