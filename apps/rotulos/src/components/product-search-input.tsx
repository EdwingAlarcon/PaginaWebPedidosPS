"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { formatCop } from "@/lib/format";
import { Input } from "@/components/ui/input";

export type ProductOption = { key: string; code: string; name: string; unitPrice: number };

const LIMIT = 20;

function searchKey(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}

/** Busca por nombre o codigo; cada palabra debe aparecer. Muestra pocos resultados con su precio. */
export function searchProducts(options: ProductOption[], query: string): ProductOption[] {
  const words = searchKey(query).split(/\s+/).filter(Boolean);
  const matches: ProductOption[] = [];
  for (const option of options) {
    const haystack = searchKey(`${option.code} ${option.name}`);
    if (words.every((word) => haystack.includes(word))) matches.push(option);
    if (matches.length === LIMIT) break;
  }
  return matches;
}

type ProductSearchInputProps = {
  value: string;
  options: ProductOption[];
  onChange: (name: string) => void;
  onSelect: (option: ProductOption) => void;
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
};

export function ProductSearchInput({ value, options, onChange, onSelect, ...inputProps }: ProductSearchInputProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const results = open ? searchProducts(options, value) : [];
  const expanded = results.length > 0;

  function choose(option: ProductOption) {
    onSelect(option);
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => Math.max(0, Math.min(results.length - 1, current + step)));
    } else if (event.key === "Enter") {
      // Enter nunca guarda el pedido desde este campo.
      event.preventDefault();
      if (results[active]) choose(results[active]);
    } else if (event.key === "Escape" && expanded) {
      event.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <Input
        {...inputProps}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
        onChange={(event) => {
          setOpen(true);
          setActive(-1);
          onChange(event.target.value);
        }}
        onFocus={() => setOpen(value.trim() === "")}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
      />
      {expanded ? (
        <ul id={listId} role="listbox" className="absolute left-0 top-full z-20 mt-1 max-h-64 w-full min-w-64 overflow-auto rounded-md border border-border bg-surface shadow-md">
          {results.map((option, index) => (
            <li
              key={option.key}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              // preventDefault: el campo no pierde el foco antes de registrar el toque.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
              className={`cursor-pointer border-b border-border px-3 py-2 text-sm last:border-0 hover:bg-surface-muted ${index === active ? "bg-surface-muted" : ""}`}
            >
              <span className="block text-foreground">{option.name}</span>
              <span className="block text-xs text-foreground-muted">{option.code} · {formatCop(option.unitPrice)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
