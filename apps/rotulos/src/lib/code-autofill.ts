import { useRef, type ChangeEvent, type FocusEvent, type KeyboardEvent } from "react";

// Autocompletar por codigo letra por letra es peligroso: al escribir "J10-32" se
// pasa por "J10-3" y, si "J10-32" no existe, quedaban el producto y el precio de
// "J10-3". Por eso al teclear se espera a salir del campo; elegir de la lista o
// pegar (valor completo) autocompleta de una vez.
function isTyping(event: ChangeEvent<HTMLInputElement>): boolean {
  const inputType = (event.nativeEvent as { inputType?: string }).inputType;
  return Boolean(inputType) && inputType !== "insertReplacementText" && inputType !== "insertFromPaste";
}

export function useCodeAutofill(setCode: (index: number, code: string) => void, fill: (index: number, code: string) => void) {
  const valueOnFocus = useRef("");
  return (index: number) => ({
    onFocus: (event: FocusEvent<HTMLInputElement>) => {
      valueOnFocus.current = event.target.value;
    },
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      setCode(index, event.target.value);
      if (!isTyping(event)) fill(index, event.target.value);
    },
    // Enter completa la linea; sin esto guardaba el pedido antes de autocompletar.
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      fill(index, event.currentTarget.value);
    },
    // Solo si cambio: volver a pasar por el campo no pisa un precio corregido a mano.
    onBlur: (event: FocusEvent<HTMLInputElement>) => {
      if (event.target.value !== valueOnFocus.current) fill(index, event.target.value);
    },
  });
}
