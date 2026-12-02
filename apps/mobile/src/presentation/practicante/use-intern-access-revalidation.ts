import { useEffect, useEffectEvent } from "react";
import { AppState } from "react-native";

export const INTERN_ACCESS_REVALIDATION_MS = 30_000;

/** Vuelve a comprobar el acceso en Convex sin interrumpir la consulta visible. */
export function useInternAccessRevalidation(
  enabled: boolean,
  hasResult: boolean,
  refresh: () => void,
) {
  const revalidate = useEffectEvent(refresh);

  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") revalidate();
    });
    return () => subscription.remove();
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !hasResult) return;
    const timer = setInterval(() => {
      if (AppState.currentState === "active") revalidate();
    }, INTERN_ACCESS_REVALIDATION_MS);
    return () => clearInterval(timer);
  }, [enabled, hasResult]);
}
