import { useAction } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../../../../convex/_generated/api";
import {
  AUDIT_CONTRACT_VERSION,
  UNAUTHORIZED_ERROR_CODE,
} from "../../../../../convex/domain/index.ts";
import { publicErrorOf } from "../../infrastructure/convex/public-error.ts";

/**
 * Objetivo de auditoría de acceso sensible aceptado por
 * `api.presentation.audit.recordSensitiveAccess` (TI2-176).
 */
export type SensitiveAccessTarget =
  | { readonly kind: "accompaniment"; readonly accompanimentId: string }
  | { readonly kind: "internal_note"; readonly accompanimentId: string }
  | { readonly kind: "follow_up"; readonly appointmentId: string }
  | { readonly kind: "appointment_online_access"; readonly appointmentId: string }
  | { readonly kind: "request"; readonly requestId: string }
  | { readonly kind: "privacy_request"; readonly requestId: string }
  | { readonly kind: "account"; readonly userId: string }
  | { readonly kind: "report" };

export type AuditedAccessState =
  | { readonly status: "loading"; readonly retry: () => void }
  | { readonly status: "allowed"; readonly retry: () => void }
  | { readonly status: "denied"; readonly retry: () => void }
  | { readonly status: "error"; readonly retry: () => void };

function serializeTarget(target: SensitiveAccessTarget): string {
  switch (target.kind) {
    case "accompaniment":
    case "internal_note":
      return `${target.kind}:${target.accompanimentId}`;
    case "follow_up":
    case "appointment_online_access":
      return `${target.kind}:${target.appointmentId}`;
    case "request":
    case "privacy_request":
      return `${target.kind}:${target.requestId}`;
    case "account":
      return `${target.kind}:${target.userId}`;
    case "report":
      return "report";
    default: {
      const _exhaustive: never = target;
      return _exhaustive;
    }
  }
}

function deserializeTarget(key: string): SensitiveAccessTarget {
  if (key === "report") {
    return { kind: "report" };
  }
  const separator = key.indexOf(":");
  const kind = key.slice(0, separator);
  const id = key.slice(separator + 1);
  switch (kind) {
    case "accompaniment":
      return { kind: "accompaniment", accompanimentId: id };
    case "internal_note":
      return { kind: "internal_note", accompanimentId: id };
    case "follow_up":
      return { kind: "follow_up", appointmentId: id };
    case "appointment_online_access":
      return { kind: "appointment_online_access", appointmentId: id };
    case "request":
      return { kind: "request", requestId: id };
    case "privacy_request":
      return { kind: "privacy_request", requestId: id };
    case "account":
      return { kind: "account", userId: id };
    default:
      return { kind: "report" };
  }
}

/**
 * Compuerta obligatoria de auditoría de acceso sensible en Web (TI2-176).
 *
 * Opera con cierre por defecto (fail-closed): mientras el Backend no confirma
 * la autorización y el registro en la bitácora mediante
 * `recordSensitiveAccess`, la vista no debe mostrar el recurso protegido. Si
 * el Backend rechaza (`unauthorized`), responde `denied` y el rechazo ya quedó
 * persistido en el servidor.
 */
export function useAuditedSensitiveAccess(
  target: SensitiveAccessTarget | null,
): AuditedAccessState {
  const recordAccess = useAction(api.presentation.audit.recordSensitiveAccess);
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<{
    readonly requestKey: string;
    readonly status: "allowed" | "denied" | "error";
  } | null>(null);

  const targetKey = target === null ? null : serializeTarget(target);
  const requestKey = targetKey === null ? null : `${targetKey}#${attempt}`;

  useEffect(() => {
    if (requestKey === null || targetKey === null) {
      return;
    }
    let cancelled = false;
    const resolvedTarget = deserializeTarget(targetKey);
    void recordAccess({ target: resolvedTarget, version: AUDIT_CONTRACT_VERSION })
      .then(() => {
        if (!cancelled) {
          setOutcome({ requestKey, status: "allowed" });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const code = publicErrorOf(error)?.code;
          setOutcome({
            requestKey,
            status: code === UNAUTHORIZED_ERROR_CODE ? "denied" : "error",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [recordAccess, requestKey, targetKey]);

  const retry = () => {
    setAttempt((current) => current + 1);
  };

  if (requestKey === null) {
    return { status: "allowed", retry };
  }
  if (outcome === null || outcome.requestKey !== requestKey) {
    return { status: "loading", retry };
  }
  return { status: outcome.status, retry };
}
