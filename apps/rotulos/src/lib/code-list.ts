export type CodeRequest = { code: string; quantity: number };

const CODE = /^(?=.*\d)[A-Z]{1,4}(-[A-Z])?-?\d{1,5}(-\d{1,3})?$/;

/**
 * Lee codigos y cantidades de un mensaje pegado (WhatsApp): "Z3887 x2, J2616",
 * "2 A1134", un codigo por linea, etc. El resto de palabras se ignora.
 */
export function parseCodeList(text: string): CodeRequest[] {
  const cleaned = text
    .toUpperCase()
    .replace(/\$\s?[\d.]+/g, " ") // precios
    .replace(/\bTALLA\s*\d+/g, " ")
    .replace(/\(\s*(\d{1,2})\s*\)/g, " *$1 ")
    .replace(/(?:\bX|\*)\s*(\d{1,2})\b/g, " *$1 ")
    .replace(/\b(\d{1,2})\s*X\b/g, " *$1 ");
  const quantities = new Map<string, number>();

  for (const segment of cleaned.split(/[\n,;]+/)) {
    const found: { code: string; quantity?: number }[] = [];
    let pending: number | undefined;
    for (const raw of segment.split(/\s+/)) {
      const token = raw.replace(/^[^A-Z0-9*]+|[^A-Z0-9]+$/g, "");
      const amount = /^\*?(\d{1,2})$/.exec(token);
      if (CODE.test(token)) {
        found.push({ code: token, quantity: pending });
        pending = undefined;
      } else if (amount) {
        const last = found[found.length - 1];
        if (last && last.quantity === undefined) last.quantity = Number(amount[1]);
        else pending = Number(amount[1]);
      }
    }
    for (const item of found) quantities.set(item.code, (quantities.get(item.code) ?? 0) + (item.quantity || 1));
  }

  return [...quantities].map(([code, quantity]) => ({ code, quantity }));
}
