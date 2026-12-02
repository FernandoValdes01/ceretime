import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  PRIVACY_REQUEST_CONTRACT_VERSION,
  type PrivacyDataCategory,
  type PrivacyRetentionDisposition,
} from "../../../../../convex/domain/index.ts";
// Provisorio (TI2-3): importa los tipos generados por ruta relativa hasta que
// el monorepo defina el alias o paquete interno compartido.
import { api } from "../../../../../convex/_generated/api";

/**
 * Política de conservación en la Web del Administrador (ADR-0003).
 *
 * Cableado delgado sobre `listPrivacyRetentionRules` y
 * `upsertPrivacyRetentionRule`. La autorización la decide el Backend: otro rol
 * recibe la denegación genérica. El prototipo no ejecuta la eliminación ni la
 * anonimización de forma automática; la regla solo deja registrada la decisión
 * de la UCT.
 */

const version = PRIVACY_REQUEST_CONTRACT_VERSION;

/** Reglas registradas; `undefined` mientras carga. */
export function useRetentionRules() {
  return useQuery(api.presentation.privacy.listPrivacyRetentionRules, { version });
}

/** Guarda la regla de una categoría, creándola si no existía. */
export function useSaveRetentionRule() {
  const save = useMutation(api.presentation.privacy.upsertPrivacyRetentionRule);
  return (input: {
    readonly category: PrivacyDataCategory;
    readonly retentionDays?: number;
    readonly disposition: PrivacyRetentionDisposition;
    readonly legalBasisNote?: string;
  }) => save({ ...input, version });
}

/** Regla registrada, derivada del contrato generado. */
export type RetentionRule = FunctionReturnType<
  typeof api.presentation.privacy.listPrivacyRetentionRules
>[number];

/** Nombre de cada categoría de datos del inventario (`docs/privacidad-inventario.md`). */
export const PRIVACY_DATA_CATEGORY_LABELS: Record<PrivacyDataCategory, string> = {
  accompaniment_requests: "Solicitudes de acompañamiento",
  accompaniments: "Acompañamientos",
  appointments: "Atenciones",
  follow_up: "Seguimiento",
  notifications: "Avisos",
  calendar: "Calendario",
  account_profile: "Perfil de la cuenta",
  audit_records: "Registros de auditoría",
};

/** Qué ocurre con los datos al vencer el plazo. */
export const PRIVACY_RETENTION_DISPOSITION_LABELS: Record<PrivacyRetentionDisposition, string> = {
  delete: "Eliminar los datos personales",
  anonymize: "Anonimizar los necesarios para estadísticas",
};
