import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrderForm } from "@/components/order-form";
import { ToastProvider } from "@/components/ui/toast";
import { ACCESSORY_CATEGORY, decodeCsv, parseAccessoryCsv, planAccessoryImport } from "@/lib/accessories";
import { getBusinessStore } from "@/lib/business-store";

const perfume = { code: "PS-H-001", productName: "PERFUME", category: "HOMBRE", unitPrice: 90000, supplierPrice: 50000, imageUrl: null };

describe("importacion de accesorios", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("lee el CSV con ; y precios con puntos, y rechaza datos malos", () => {
    const ok = parseAccessoryCsv('codigo;descripcion;precio\nj10-32;"Juego; redondo";$10.000\n;;\n');
    expect(ok).toEqual({ rows: [{ code: "J10-32", productName: "JUEGO; REDONDO", unitPrice: 10000 }], errors: [] });

    const bad = parseAccessoryCsv("codigo,descripcion,precio\nA1,Anillo,abc\nA2,Anillo,5000\nA2,Anillo,6000\n");
    expect(bad.errors).toHaveLength(2);
  });

  it("lee archivos guardados por Excel en Windows-1252", () => {
    expect(decodeCsv(new Uint8Array([0x63, 0x6f, 0x72, 0x61, 0x7a, 0xf3, 0x6e]).buffer)).toBe("corazón");
  });

  it("reemplaza el mes anterior sin tocar perfumes", async () => {
    const store = getBusinessStore();
    await store.saveProductCode(perfume);
    await store.replaceAccessories([{ code: "Z1", productName: "ARETE VIEJO", unitPrice: 1000 }], []);

    const rows = [
      { code: "A1", productName: "ANILLO", unitPrice: 2000 },
      { code: "A2", productName: "ANILLO", unitPrice: 3000 },
      { code: "PS-H-001", productName: "INTRUSO", unitPrice: 1 },
    ];
    const plan = planAccessoryImport(rows, await store.listProductCodes());
    expect(plan.conflicts).toEqual(["PS-H-001"]);
    expect(plan.remove.map((product) => product.code)).toEqual(["Z1"]);
    expect(plan.write.map((row) => row.productName)).toEqual(["ANILLO (A1)", "ANILLO (A2)"]);

    const perfumeId = (await store.listProductCodes()).find((product) => product.code === "PS-H-001")!.id;
    await store.replaceAccessories(plan.write, [...plan.remove.map((product) => product.id), perfumeId]);
    const after = await store.listProductCodes();
    expect(after.map((product) => product.code).sort()).toEqual(["A1", "A2", "PS-H-001"]);
    expect(after.find((product) => product.code === "PS-H-001")).toMatchObject({ productName: "PERFUME", unitPrice: 90000 });
    expect(after.find((product) => product.code === "A1")?.category).toBe(ACCESSORY_CATEGORY);
  });

  it("no deja el precio de J10-3 al escribir un J10-32 que no existe", async () => {
    await getBusinessStore().replaceAccessories([{ code: "J10-3", productName: "JUEGO TRES", unitPrice: 7000 }], []);
    const user = userEvent.setup();
    render(<ToastProvider><OrderForm /></ToastProvider>);
    await waitFor(() => expect(screen.getByRole("option", { name: "Accesorios celeste" })).toBeInTheDocument());

    await user.type(screen.getByLabelText("Código"), "J10-32");
    await user.tab();
    expect(screen.getByLabelText("Producto")).toHaveValue("");

    await user.clear(screen.getByLabelText("Código"));
    await user.type(screen.getByLabelText("Código"), "J10-3");
    await user.tab();
    expect(screen.getByLabelText("Producto")).toHaveValue("JUEGO TRES");
  });
});
