import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../../../convex/_generated/api";
import {
  AUDIT_CONTRACT_VERSION,
  AUDIT_PAGE_LIMIT_DEFAULT,
  type AuditAction,
  type AuditActorRole,
  type AuditCategory,
  type AuditOutcome,
  type AuditResourceType,
  type AuditResult,
} from "../../../../../convex/domain/index.ts";
import { appointmentStatusLabel } from "./gestion-labels.ts";

/**
 * Adaptador de consulta de la bitácora de auditoría para Administración (TI2-176).
 *
 * Envoltorio delgado sobre `api.presentation.audit.listAuditEvents`: la
 * autorización por rol, el registro de rechazos, la validación de filtros y la
 * paginación acotada viven en el Backend. Aquí solo se derivan tipos desde el
 * contrato público y se traducen los literales del dominio al español.
 */

export type AuditLogPageData = FunctionReturnType<typeof api.presentation.audit.listAuditEvents>;
export type AuditLogEntryData = AuditLogPageData["items"][number];

export interface AuditLogFilterState {
  readonly from: string;
  readonly to: string;
  readonly category: AuditCategory | "";
  readonly resourceType: AuditResourceType | "";
  readonly outcome: AuditOutcome | "";
  readonly actorRole: AuditActorRole | "";
}

export const EMPTY_AUDIT_FILTERS: AuditLogFilterState = {
  from: "",
  to: "",
  category: "",
  resourceType: "",
  outcome: "",
  actorRole: "",
};

export function useListAuditEvents() {
  return useAction(api.presentation.audit.listAuditEvents);
}

/** Construye los argumentos exactos del contrato v1 para `listAuditEvents`. */
export function toListAuditEventsArgs(
  filters: AuditLogFilterState,
  cursor: string | null = null,
  limit: number = AUDIT_PAGE_LIMIT_DEFAULT,
) {
  const from = filters.from.trim();
  const to = filters.to.trim();
  return {
    ...(from === "" ? {} : { from }),
    ...(to === "" ? {} : { to }),
    ...(filters.category === "" ? {} : { category: filters.category }),
    ...(filters.resourceType === "" ? {} : { resourceType: filters.resourceType }),
    ...(filters.outcome === "" ? {} : { outcome: filters.outcome }),
    ...(filters.actorRole === "" ? {} : { actorRole: filters.actorRole }),
    limit,
    cursor,
    version: AUDIT_CONTRACT_VERSION,
  };
}

/** Etiqueta en español de cada categoría funcional de auditoría. */
export function auditCategoryLabel(category: AuditCategory): string {
  switch (category) {
    case "access":
      return "Acceso";
    case "change":
      return "Cambio";
    case "export":
      return "Exportación";
    case "deletion":
      return "Eliminación";
    case "rejection":
      return "Rechazo";
    default: {
      const _exhaustive: never = category;
      return _exhaustive;
    }
  }
}

/** Etiqueta en español del desenlace binario de autorización. */
export function auditOutcomeLabel(outcome: AuditOutcome): string {
  switch (outcome) {
    case "allowed":
      return "Permitido";
    case "denied":
      return "Rechazado";
    default: {
      const _exhaustive: never = outcome;
      return _exhaustive;
    }
  }
}

/** Etiqueta en español del rol del actor registrado. */
export function auditActorRoleLabel(role: AuditActorRole): string {
  switch (role) {
    case "student":
      return "Estudiante";
    case "professional":
      return "Profesional";
    case "intern":
      return "Practicante";
    case "admin":
      return "Administrador";
    case "anonymous":
      return "Sin sesión o sin perfil";
    default: {
      const _exhaustive: never = role;
      return _exhaustive;
    }
  }
}

/** Etiqueta en español de cada tipo de recurso auditado. */
export function auditResourceTypeLabel(resourceType: AuditResourceType): string {
  switch (resourceType) {
    case "appointment":
      return "Atención";
    case "accompaniment":
      return "Acompañamiento";
    case "internal_note":
      return "Nota interna";
    case "follow_up":
      return "Seguimiento";
    case "request":
      return "Solicitud";
    case "account":
      return "Cuenta";
    case "assignment":
      return "Asignación";
    case "space":
      return "Espacio";
    case "availability":
      return "Disponibilidad";
    case "privacy_request":
      return "Solicitud de privacidad";
    case "personal_data_export":
      return "Exportación de datos personales";
    case "report":
      return "Reporte agregado";
    case "calendar":
      return "Calendario";
    case "push_subscription":
      return "Suscripción de avisos";
    case "audit_log":
      return "Bitácora de auditoría";
    default: {
      const _exhaustive: never = resourceType;
      return _exhaustive;
    }
  }
}

/** Etiqueta en español del resultado detallado del evento. */
export function auditResultLabel(result: AuditResult): string {
  switch (result) {
    case "allowed":
      return "Permitido";
    case "succeeded":
      return "Completado";
    case "deleted":
      return "Eliminado";
    case "denied":
      return "Rechazado";
    case "scheduled":
    case "completed":
    case "cancelled_by_student":
    case "cancelled_by_cereti":
    case "rescheduled":
    case "no_show":
    case "no_show_justified":
    case "no_show_unjustified":
      return appointmentStatusLabel(result);
    default: {
      const _exhaustive: never = result;
      return _exhaustive;
    }
  }
}

/** Etiqueta en español de cada acción auditada del catálogo único. */
export function auditActionLabel(action: AuditAction): string {
  switch (action) {
    // TI2-128: agenda
    case "booked":
      return "Atención reservada";
    case "cancelled":
      return "Atención cancelada";
    case "rescheduled":
      return "Atención reagendada";
    case "attendance_recorded":
      return "Asistencia registrada";
    // Accesos relevantes
    case "accompaniment:read":
      return "Consulta de acompañamiento";
    case "internal_note:read":
      return "Consulta de nota interna";
    case "follow_up:read":
      return "Consulta de seguimiento";
    case "appointment:online_access_read":
      return "Consulta de acceso en línea";
    case "request:read":
      return "Consulta de solicitud";
    case "privacy_request:read":
      return "Consulta de solicitud de privacidad";
    case "account:read":
      return "Consulta de cuenta";
    case "report:read":
      return "Consulta de reportes agregados";
    case "audit:read":
      return "Consulta de bitácora de auditoría";
    // Agenda y seguimiento extendidos
    case "appointment:justification_submitted":
      return "Justificación de inasistencia enviada";
    case "appointment:justification_reviewed":
      return "Justificación de inasistencia revisada";
    case "appointment:online_access_updated":
      return "Enlace en línea actualizado";
    case "follow_up:saved":
      return "Seguimiento guardado";
    // Acompañamientos y asignaciones
    case "assignment:granted":
      return "Asignación concedida";
    case "assignment:updated":
      return "Asignación actualizada";
    case "assignment:revoked":
      return "Asignación revocada";
    case "accompaniment:status_changed":
      return "Estado de acompañamiento actualizado";
    case "accompaniment:needs_updated":
      return "Necesidades de acceso actualizadas";
    // Solicitudes de acompañamiento
    case "request:created":
      return "Solicitud registrada";
    case "request:taken":
      return "Solicitud tomada para revisión";
    case "request:released":
      return "Solicitud liberada a bandeja";
    case "request:info_requested":
      return "Información adicional solicitada";
    case "request:info_responded":
      return "Información adicional respondida";
    case "request:accepted":
      return "Solicitud aceptada";
    case "request:closed":
      return "Solicitud cerrada sin acompañamiento";
    case "request:cancelled":
      return "Solicitud cancelada";
    case "request:referred":
      return "Solicitud derivada a otra unidad";
    case "request:referral_updated":
      return "Seguimiento de derivación actualizado";
    // Cuentas, espacios y disponibilidad
    case "account:enabled":
      return "Cuenta habilitada";
    case "account:revoked":
      return "Cuenta revocada";
    case "space:created":
      return "Espacio creado";
    case "space:updated":
      return "Espacio actualizado";
    case "space:status_changed":
      return "Vigencia de espacio actualizada";
    case "availability:block_created":
      return "Bloque de disponibilidad creado";
    case "availability:block_updated":
      return "Bloque de disponibilidad actualizado";
    case "availability:block_status_changed":
      return "Vigencia de bloque actualizada";
    case "availability:exception_created":
      return "Excepción de disponibilidad creada";
    case "availability:exception_deleted":
      return "Excepción de disponibilidad eliminada";
    // Privacidad y umbral de reportes
    case "privacy_request:submitted":
      return "Solicitud de privacidad enviada";
    case "privacy_request:review_started":
      return "Revisión de solicitud de privacidad iniciada";
    case "privacy_request:resolved":
      return "Solicitud de privacidad resuelta";
    case "privacy_request:extended":
      return "Plazo de solicitud de privacidad prorrogado";
    case "privacy_request:delivery_recorded":
      return "Constancia de envío de privacidad registrada";
    case "report:threshold_updated":
      return "Tamaño mínimo de grupo actualizado";
    // Exportaciones y canales externos
    case "report:exported":
      return "Reporte agregado exportado";
    case "personal_data:exported":
      return "Exportación de datos personales generada";
    case "personal_data:downloaded":
      return "Exportación de datos personales descargada";
    case "calendar:exported":
      return "Atención exportada a calendario";
    case "calendar:linked":
      return "Vínculo de calendario confirmado";
    case "calendar:disconnected":
      return "Vínculo de calendario desconectado";
    case "push_subscription:activated":
      return "Suscripción de avisos activada";
    case "push_subscription:deleted":
      return "Suscripción de avisos eliminada";
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}
