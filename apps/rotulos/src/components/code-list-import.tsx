"use client";

import { useState } from "react";
import { parseCodeList } from "@/lib/code-list";
import { formatCop } from "@/lib/format";
import type { ProductCode } from "@/lib/business-types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";

export type CodeListLine = { product: ProductCode; quantity: number };

/** Pega los codigos que manda el cliente y crea todas las lineas de una vez. */
export function CodeListImport({ products, onAdd }: { products: ProductCode[]; onAdd: (lines: CodeListLine[]) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");

  const byCode = new Map(products.map((product) => [product.code.trim().toUpperCase(), product]));
  const requests = parseCodeList(text);
  const found = requests.flatMap((request) => {
    const product = byCode.get(request.code);
    return product ? [{ product, quantity: request.quantity }] : [];
  });
  const missing = requests.filter((request) => !byCode.has(request.code));

  function add() {
    onAdd(found);
    // Lo que no se reconocio se queda escrito para resolverlo a mano.
    setText(missing.map((request) => `${request.code} x${request.quantity}`).join("\n"));
    if (missing.length === 0) setOpen(false);
  }

  if (!open) {
    return (
      <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => setOpen(true)}>
        Pegar lista de códigos
      </Button>
    );
  }

  return (
    <div className="mt-3 space-y-2 rounded-md border border-border p-3">
      <Textarea
        aria-label="Lista de códigos"
        rows={4}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="Ej.: Z3887 x2, J2616, A1134"
      />
      {found.length > 0 ? (
        <ul className="max-h-48 overflow-auto text-sm text-foreground-muted">
          {found.map((line) => (
            <li key={line.product.code}>
              {line.quantity} x {line.product.code} · {line.product.productName} · {formatCop(line.product.unitPrice)}
            </li>
          ))}
        </ul>
      ) : null}
      {missing.length > 0 ? (
        <p role="alert" className="text-sm font-medium text-danger">
          No están en el catálogo: {missing.map((request) => request.code).join(", ")}
        </p>
      ) : null}
      <div className="flex gap-2">
        {found.length > 0 ? (
          <Button type="button" size="sm" onClick={add}>
            Agregar {found.length} producto{found.length === 1 ? "" : "s"}
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cerrar
        </Button>
      </div>
    </div>
  );
}
