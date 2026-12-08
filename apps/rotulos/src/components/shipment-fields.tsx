import { LABEL_SIZES } from "@/lib/types";
import type { LabelDraft } from "@/lib/types";
import { isPersonalDelivery, PERSONAL_DELIVERY_CARRIER } from "@/lib/label-tracking";
import { PRINTABLE_LABEL_LIMITS } from "@/lib/validation";
import { Card, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { FormField } from "@/components/ui/form-field";

export function ShipmentFields({ value, onChange, errors, allowManualEdit }: { value: LabelDraft; onChange: (value: LabelDraft) => void; errors: Record<string, string>; allowManualEdit: boolean }) {
  const set = <K extends keyof LabelDraft>(key: K, next: LabelDraft[K]) => onChange({ ...value, [key]: next });
  return (
    <Card role="group" aria-label="Datos del envío">
      <CardTitle>Datos del envío</CardTitle>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <FormField
          label="Número de pedido"
          htmlFor="orderNumber"
          hint={`Maximo ${PRINTABLE_LABEL_LIMITS.orderNumber} caracteres para imprimirlo completo.`}
          error={errors.orderNumber}
        >
          <Input
            id="orderNumber"
            value={value.orderNumber}
            disabled={!allowManualEdit}
            maxLength={PRINTABLE_LABEL_LIMITS.orderNumber}
            onChange={(event) => set("orderNumber", event.target.value)}
          />
        </FormField>
        <FormField label="Fecha" htmlFor="date" error={errors.date}>
          <Input id="date" type="date" value={value.date} onChange={(event) => set("date", event.target.value)} />
        </FormField>
        <FormField
          label="Transportadora"
          htmlFor="carrier"
          hint={`Maximo ${PRINTABLE_LABEL_LIMITS.carrier} caracteres para imprimirla completa.`}
          error={errors.carrier}
        >
          <Input
            id="carrier"
            value={value.carrier}
            maxLength={PRINTABLE_LABEL_LIMITS.carrier}
            onChange={(event) => set("carrier", event.target.value)}
          />
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isPersonalDelivery(value.carrier)}
              onChange={(event) => set("carrier", event.target.checked ? PERSONAL_DELIVERY_CARRIER : "")}
            />
            Entrega personal (sin guía)
          </label>
        </FormField>
        <FormField label="Tamaño del rótulo">
          <Select value={value.size} onChange={(event) => set("size", event.target.value as LabelDraft["size"])}>
            {Object.entries(LABEL_SIZES).map(([key, info]) => (
              <option key={key} value={key}>
                {info.label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Metodo de pago">
          <Select
            value={value.paymentMethod}
            onChange={(event) => set("paymentMethod", event.target.value as LabelDraft["paymentMethod"])}
          >
            <option value="pagado">Pagado</option>
            <option value="contraentrega">Contraentrega</option>
          </Select>
        </FormField>
        <FormField
          label="Valor contraentrega"
          htmlFor="codAmount"
          hint="Maximo $9.999.999 para imprimirlo completo."
          error={errors.codAmount}
        >
          <CurrencyInput
            id="codAmount"
            max={PRINTABLE_LABEL_LIMITS.numeric.codAmount}
            value={value.codAmount}
            onValueChange={(next) => set("codAmount", next)}
          />
        </FormField>
        <FormField
          label="Cantidad de paquetes"
          htmlFor="packageCount"
          hint={`Maximo ${PRINTABLE_LABEL_LIMITS.numeric.packageCount} paquetes para imprimirlos completos.`}
          error={errors.packageCount}
        >
          <Input
            id="packageCount"
            type="number"
            min="1"
            max={PRINTABLE_LABEL_LIMITS.numeric.packageCount}
            value={value.packageCount}
            onChange={(event) => set("packageCount", event.target.value ? Number(event.target.value) : 0)}
          />
        </FormField>
      </div>
    </Card>
  );
}
