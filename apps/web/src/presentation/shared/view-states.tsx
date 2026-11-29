import type { ReactNode } from "react";
import "./view-states.css";

/**
 * Estados de vista comunes de la Web (TI2-134).
 *
 * Cuatro estados con un solo lenguaje: carga, sin datos, error y acceso
 * denegado. Todos comunican en texto lo que ocurre y cómo seguir; ninguno
 * depende solo del color. La carga y el vacío se anuncian con `role="status"`,
 * el error y la denegación con `role="alert"`, y el error ofrece reintentar la
 * operación que falló.
 *
 * No contienen reglas de negocio: la pantalla decide el mensaje y la acción,
 * y la autorización efectiva sigue en Convex.
 */

/** Mensaje genérico de denegación, sin exponer el motivo ni la existencia. */
export const ACCESS_DENIED_MESSAGE =
  "No autorizado. Pide acceso por el canal oficial si corresponde.";

/** Operación en curso: se anuncia sin bloquear el resto de la vista. */
export function LoadingState({ label }: { label: string }) {
  return (
    <p role="status" className="view-state view-state--loading">
      {label}
    </p>
  );
}

/** Acentos disponibles en `DESIGN.md` para el borde superior de `EmptyState`. */
export type EmptyStateAccent = "secondary" | "green" | "blue" | "tertiary" | "primary";

const EMPTY_ACCENT_CLASS: Record<EmptyStateAccent, string> = {
  secondary: "",
  green: " view-state--empty-green",
  blue: " view-state--empty-blue",
  tertiary: " view-state--empty-tertiary",
  primary: " view-state--empty-primary",
};

/** Sin datos: explica por qué está vacío y qué hacer para que se llene. */
export function EmptyState({
  title,
  accent = "secondary",
  children,
}: {
  title: string;
  accent?: EmptyStateAccent;
  children?: ReactNode;
}) {
  return (
    <div role="status" className={`view-state view-state--empty${EMPTY_ACCENT_CLASS[accent]}`}>
      <p className="view-state__title">{title}</p>
      {children}
    </div>
  );
}

/** Operación fallida: anuncia el mensaje y permite reintentar. */
export function ErrorState({
  message,
  onRetry,
  retryLabel = "Reintentar",
  tone,
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  /** Variante visual de administración: caja blanca de bordes rectos. */
  tone?: "admin";
}) {
  return (
    <div>
      <p
        role="alert"
        className={
          tone === "admin" ? "view-state view-state--admin" : "view-state view-state--error"
        }
      >
        {message}
      </p>
      {onRetry === undefined ? null : (
        <div className="view-state__actions">
          <button type="button" className="view-state__retry" onClick={onRetry}>
            {retryLabel}
          </button>
        </div>
      )}
    </div>
  );
}

/** Acceso denegado: aviso genérico y una salida hacia el canal oficial. */
export function DeniedState({
  title = ACCESS_DENIED_MESSAGE,
  description,
  tone,
}: {
  title?: string;
  description?: string;
  /** Variante visual de administración: caja blanca de bordes rectos. */
  tone?: "admin";
}) {
  return (
    <div
      className={
        tone === "admin" ? "view-state view-state--admin" : "view-state view-state--denied"
      }
    >
      <p role="alert" className="view-state__title">
        {title}
      </p>
      {description === undefined ? null : <p>{description}</p>}
    </div>
  );
}
