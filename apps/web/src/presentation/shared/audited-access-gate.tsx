import type { ReactNode } from "react";
import { useAuditedSensitiveAccess, type SensitiveAccessTarget } from "./use-audited-access.ts";
import { DeniedState, ErrorState, LoadingState } from "./view-states.tsx";

/**
 * Compuerta visual fail-closed de auditoría de acceso sensible (TI2-176).
 *
 * Ejecuta `recordSensitiveAccess` antes de montar `children`: si el Backend
 * rechaza (`unauthorized`), muestra `DeniedState` y el rechazo ya quedó
 * persistido en auditoría; si ocurre un fallo técnico, muestra `ErrorState`
 * con reintento y nunca expone el contenido protegido.
 */
export function AuditedAccessGate({
  target,
  loadingLabel,
  deniedTitle,
  deniedDescription,
  tone,
  children,
}: {
  readonly target: SensitiveAccessTarget;
  readonly loadingLabel: string;
  readonly deniedTitle?: string;
  readonly deniedDescription?: string;
  readonly tone?: "admin";
  readonly children: ReactNode;
}) {
  const access = useAuditedSensitiveAccess(target);

  if (access.status === "loading") {
    return <LoadingState label={loadingLabel} />;
  }
  if (access.status === "denied") {
    return <DeniedState title={deniedTitle} description={deniedDescription} tone={tone} />;
  }
  if (access.status === "error") {
    return (
      <ErrorState
        message="No pudimos verificar ni registrar el acceso a este recurso. Inténtalo de nuevo."
        tone={tone}
        onRetry={access.retry}
      />
    );
  }
  return <>{children}</>;
}
