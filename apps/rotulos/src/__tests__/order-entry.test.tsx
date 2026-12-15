import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrderForm } from "@/components/order-form";
import { ToastProvider } from "@/components/ui/toast";
import { createBlankOrderDraft, getBusinessStore } from "@/lib/business-store";
import { parseCodeList } from "@/lib/code-list";
import { buildSupplierOrder, supplierOrderText } from "@/lib/supplier-order";

async function renderWithAccessories() {
  await getBusinessStore().replaceAccessories(
    [
      { code: "Z3887", productName: "ARETE CORAZON", unitPrice: 24000 },
      { code: "J2616", productName: "JUEGO FLORES", unitPrice: 34000 },
    ],
    [],
  );
  const user = userEvent.setup();
  render(<ToastProvider><OrderForm /></ToastProvider>);
  await waitFor(() => expect(screen.getByRole("combobox", { name: /categor/i })).toHaveValue("ACCESORIOS CELESTE"));
  return user;
}

describe("captura de pedidos", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("lee codigos y cantidades de un mensaje pegado", () => {
    expect(parseCodeList("Hola, quiero z3887 x2 y J10-32\n3 A1134 (2 de ellos no)\nJ2616 $34.000, A957 talla 7\nZ3887\n3001234567")).toEqual([
      { code: "Z3887", quantity: 3 },
      { code: "J10-32", quantity: 1 },
      { code: "A1134", quantity: 3 },
      { code: "J2616", quantity: 1 },
      { code: "A957", quantity: 1 },
    ]);
  });

  it("crea las lineas pegadas y avisa las que no existen", async () => {
    const user = await renderWithAccessories();
    await user.click(screen.getByRole("button", { name: "Pegar lista de códigos" }));
    await user.type(screen.getByLabelText("Lista de códigos"), "Z3887 x2, J2616, A9999");
    expect(screen.getByRole("alert")).toHaveTextContent("A9999");
    await user.click(screen.getByRole("button", { name: "Agregar 2 productos" }));

    expect(screen.getAllByLabelText("Producto").map((input) => (input as HTMLInputElement).value)).toEqual(["ARETE CORAZON", "JUEGO FLORES"]);
    expect(screen.getAllByLabelText("Cantidad")[0]).toHaveValue(2);
  });

  it("busca por palabras y llena la linea al elegir", async () => {
    const user = await renderWithAccessories();
    await user.type(screen.getByLabelText("Producto"), "flores");
    await user.click(screen.getByRole("option", { name: /JUEGO FLORES/ }));

    expect(screen.getByLabelText("Código")).toHaveValue("J2616");
    expect(screen.getByLabelText("Producto")).toHaveValue("JUEGO FLORES");
  });

  it("Enter en el codigo completa la linea sin guardar el pedido", async () => {
    const user = await renderWithAccessories();
    await user.type(screen.getByPlaceholderText("Busca o escribe un cliente nuevo"), "Cliente");
    await user.type(screen.getByLabelText("Código"), "Z3887{Enter}");

    expect(screen.getByLabelText("Producto")).toHaveValue("ARETE CORAZON");
    expect(await getBusinessStore().listOrders()).toHaveLength(0);
  });

  it("no guarda en silencio un pedido con un codigo sin producto", async () => {
    const user = await renderWithAccessories();
    await user.type(screen.getByPlaceholderText("Busca o escribe un cliente nuevo"), "Cliente");
    await user.type(screen.getByLabelText("Código"), "Z3887{Enter}");
    await user.click(screen.getByRole("button", { name: "Agregar producto" }));
    await user.type(screen.getAllByLabelText("Código")[1], "A9999");
    await user.click(screen.getByRole("button", { name: "Guardar pedido" }));

    expect(screen.getByText(/código sin producto/)).toBeInTheDocument();
    expect(await getBusinessStore().listOrders()).toHaveLength(0);
  });

  it("resume los datos de un cliente registrado completo y deja editarlos", async () => {
    await getBusinessStore().saveOrder({
      ...createBlankOrderDraft(),
      customer: { ...createBlankOrderDraft().customer, fullName: "Ana Ruiz", phone: "3001112233", city: "Medellin", address: "Calle 1" },
      items: [{ productCode: "A", productName: "Aretes", category: "", quantity: 1, unitPrice: 1000 }],
    });
    const user = userEvent.setup();
    render(<ToastProvider><OrderForm /></ToastProvider>);
    await waitFor(() => expect(document.querySelector('option[value="ANA RUIZ"]')).not.toBeNull());
    await user.type(screen.getByPlaceholderText("Busca o escribe un cliente nuevo"), "ANA RUIZ");

    expect(screen.queryByLabelText("Teléfono")).not.toBeInTheDocument();
    expect(screen.getByText(/3001112233 · /)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Editar datos" }));
    expect(screen.getByLabelText("Teléfono")).toHaveValue("3001112233");
  });

  it("suma por codigo los accesorios pedidos y deja fuera los perfumes", async () => {
    const order = createBlankOrderDraft();
    order.customer.fullName = "ANA";
    order.items = [
      { productCode: "Z3887", productName: "ARETE", category: "", quantity: 2, unitPrice: 1 },
      { productCode: "PS-H-001", productName: "PERFUME", category: "HOMBRE", quantity: 1, unitPrice: 1 },
    ];
    const store = getBusinessStore();
    await store.saveOrder(order);
    await store.saveOrder({ ...order, customer: { ...order.customer, fullName: "LUZ" } });

    const lines = buildSupplierOrder(await store.listOrders());
    expect(supplierOrderText(lines)).toBe("4 x Z3887 - ARETE");
    expect(lines[0].customers).toHaveLength(2);
  });
});
