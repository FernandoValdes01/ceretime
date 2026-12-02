import { useCallback, useState } from "react";

/**
 * Aviso flotante de confirmación (TI2-169).
 *
 * Guarda el mensaje para que `Toast` lo anuncie con `role="status"`. No se
 * retira por tiempo (WCAG 2.2.1, TI2-178): antes desaparecía a los 5 s y quien
 * lee despacio o usa ampliación no alcanzaba a leerlo. Queda hasta que la
 * persona lo cierra o hasta que otra acción lo reemplaza.
 */
export function useToast() {
  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((message: string) => setToast(message), []);
  const dismissToast = useCallback(() => setToast(null), []);
  return { toast, showToast, dismissToast };
}
