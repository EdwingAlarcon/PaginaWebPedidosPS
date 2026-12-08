import { describe, expect, it } from "vitest";
import { isPersonalDelivery } from "@/lib/label-tracking";
import { isPendingTrackingLabel } from "@/lib/tracking-match";
import type { LabelRecord } from "@/lib/types";

const label = (carrier: string) => ({ carrier, status: "generado", trackingNumber: null }) as LabelRecord;

describe("entrega personal", () => {
  it("no queda pendiente de guía", () => {
    expect(isPersonalDelivery(" Entrega Personal ")).toBe(true);
    expect(isPendingTrackingLabel(label("ENTREGA PERSONAL"))).toBe(false);
    expect(isPendingTrackingLabel(label("INTERRAPIDISIMO"))).toBe(true);
  });
});
