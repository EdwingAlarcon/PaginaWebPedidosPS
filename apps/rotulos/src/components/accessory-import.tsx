"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { FileUp } from "lucide-react";
import { getBusinessStore } from "@/lib/business-store";
import { decodeCsv, isAccessory, parseAccessoryCsv, planAccessoryImport, type AccessoryPlan, type AccessoryRow } from "@/lib/accessories";
import { formatCop } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";

type Preview = { rows: AccessoryRow[]; plan: AccessoryPlan; current: number; fileName: string };

export function AccessoryImport({ onImported }: { onImported: () => void }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const toast = useToast();

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPreview(null);
    setErrors([]);
    try {
      const { rows, errors: problems } = parseAccessoryCsv(decodeCsv(await file.arrayBuffer()));
      if (problems.length > 0) return setErrors(problems);
      if (rows.length === 0) return setErrors(["El archivo no tiene productos."]);
      const existing = await getBusinessStore().listProductCodes();
      setPreview({ rows, plan: planAccessoryImport(rows, existing), current: existing.filter(isAccessory).length, fileName: file.name });
    } catch {
      setErrors(["No se pudo leer el archivo."]);
    }
  }

  async function confirmImport() {
    if (!preview) return;
    setWorking(true);
    try {
      const store = getBusinessStore();
      // Se recalcula con el catalogo actual por si cambio desde la vista previa.
      const plan = planAccessoryImport(preview.rows, await store.listProductCodes());
      await store.replaceAccessories(plan.write, plan.remove.map((product) => product.id));
      setPreview(null);
      onImported();
      toast.push({ variant: "success", title: `Accesorios cargados: ${plan.added} nuevos, ${plan.updated} actualizados, ${plan.remove.length} retirados.` });
    } catch {
      toast.push({ variant: "danger", title: "No se pudo completar la carga. Vuelve a intentarlo con el mismo archivo." });
    } finally {
      setWorking(false);
    }
  }

  return (
    <Card className="mb-4 space-y-3">
      <div>
        <CardTitle>Importar accesorios del mes</CardTitle>
        <p className="mt-1 text-sm text-foreground-muted">
          Archivo CSV con las columnas código, descripción y precio. Reemplaza los accesorios anteriores; los perfumes y los
          pedidos no se tocan. Antes de la primera carga, descarga el backup en Configuración.
        </p>
      </div>
      <input ref={fileInput} type="file" accept=".csv,text/csv" onChange={handleFile} aria-label="Archivo de accesorios" className="sr-only" tabIndex={-1} />
      <Button type="button" variant="secondary" size="sm" onClick={() => fileInput.current?.click()}>
        <FileUp className="size-4" aria-hidden="true" />
        Seleccionar archivo
      </Button>

      {errors.length > 0 ? (
        <div role="alert" className="text-sm text-danger">
          <p className="font-medium">Corrige el archivo antes de cargarlo:</p>
          <ul className="list-disc pl-5">
            {errors.slice(0, 10).map((error) => <li key={error}>{error}</li>)}
          </ul>
          {errors.length > 10 ? <p>y {errors.length - 10} más.</p> : null}
        </div>
      ) : null}

      {preview ? (
        <div className="space-y-2 text-sm">
          <p className="font-medium">
            {preview.fileName}: {preview.plan.added} nuevos, {preview.plan.updated} actualizados, {preview.plan.unchanged} sin
            cambios, {preview.plan.remove.length} se retiran.
          </p>
          {preview.rows.length < preview.current / 2 ? (
            <p role="alert" className="text-danger">
              El archivo trae {preview.rows.length} productos y hoy hay {preview.current}. Revisa que esté completo.
            </p>
          ) : null}
          {preview.plan.conflicts.length > 0 ? (
            <p role="alert" className="text-danger">
              Se omiten {preview.plan.conflicts.length} códigos que ya son de otra categoría: {preview.plan.conflicts.slice(0, 8).join(", ")}.
            </p>
          ) : null}
          <ul className="text-foreground-muted">
            {preview.plan.write.slice(0, 8).map((row) => (
              <li key={row.code}>{row.code} · {row.productName} · {formatCop(row.unitPrice)}</li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button type="button" size="sm" loading={working} onClick={confirmImport}>Confirmar carga</Button>
            <Button type="button" size="sm" variant="ghost" disabled={working} onClick={() => setPreview(null)}>Cancelar</Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
