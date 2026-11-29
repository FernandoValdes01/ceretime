import { useEffect } from "react";
import { AppState } from "react-native";

export const INTERN_ACCESS_REVALIDATION_MS = 30_000;

/** Oculta los datos de la lectura previa al volver a comprobar el acceso en Convex. */
export function useInternAccessRevalidation(
  enabled: boolean,
  hasResult: boolean,
  reload: () => void,
) {
  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") reload();
    });
    return () => subscription.remove();
  }, [enabled, reload]);

  useEffect(() => {
    if (!enabled || !hasResult) return;
    const timer = setTimeout(() => {
      if (AppState.currentState === "active") reload();
    }, INTERN_ACCESS_REVALIDATION_MS);
    return () => clearTimeout(timer);
  }, [enabled, hasResult, reload]);
}
