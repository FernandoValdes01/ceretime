import { APPOINTMENT_STATUS_VALUES, type AppointmentStatus } from "../appointments/appointment";
import {
  APPOINTMENT_AUDIT_ACTION_VALUES,
  type AppointmentAuditAction,
} from "../appointments/audit";
import { isValidCivilDate } from "../availability/availability";
import { isUsableInstant } from "../calendar/civil_days";
import { ROLE_VALUES, type Role } from "../identity/roles";

/**
 * Modelo de dominio de la bitácora de auditoría extendida (TI2-176).
 *
 * Extiende sin duplicar el evento mínimo de cambios de agenda de TI2-128
 * (`domain/appointments/audit.ts`): reutiliza sus acciones (`booked`,
 * `cancelled`, `rescheduled`, `attendance_recorded`) y sus estados resultantes
 * (`APPOINTMENT_STATUS_VALUES`) como parte de una única representación para
 * accesos relevantes, cambios, exportaciones, eliminaciones y rechazos.
 *
 * Dominio puro: no importa Convex, React ni Expo. Ningún campo admite texto
 * libre ni contenido sensible (notas internas, necesidades de acceso, motivos,
 * correos ni nombres): solo metadatos acotados (actor, rol, fecha, acción,
 * tipo y referencia opaca del recurso y resultado).
 */

/** Versión vigente del contrato público de consulta de auditoría. */
export const AUDIT_CONTRACT_VERSION = "v1" as const;
export type AuditContractVersion = typeof AUDIT_CONTRACT_VERSION;

/** Tamaño por defecto y máximo de página en la consulta paginada. */
export const AUDIT_PAGE_LIMIT_DEFAULT = 25;
export const AUDIT_PAGE_LIMIT_MAX = 50;

/** Periodo máximo consultable en una sola petición (días corridos inclusivos). */
export const AUDIT_MAX_PERIOD_DAYS = 366;

/** Longitud máxima de una referencia opaca de recurso. */
export const AUDIT_RESOURCE_ID_MAX_LENGTH = 128;

/**
 * Roles posibles del actor registrado en auditoría.
 * `anonymous` cubre intentos sin sesión o sin perfil vinculado en `users`.
 */
export const AUDIT_ACTOR_ROLE_VALUES = [...ROLE_VALUES, "anonymous"] as const;
export type AuditActorRole = (typeof AUDIT_ACTOR_ROLE_VALUES)[number];

/** Categoría funcional del evento de auditoría. */
export const AUDIT_CATEGORY_VALUES = [
  "access",
  "change",
  "export",
  "deletion",
  "rejection",
] as const;
export type AuditCategory = (typeof AUDIT_CATEGORY_VALUES)[number];

/** Resultado normalizado de autorización/operación para filtrado y presentación. */
export const AUDIT_OUTCOME_VALUES = ["allowed", "denied"] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOME_VALUES)[number];

/** Tipos de recurso auditados, expresados con el vocabulario del proyecto. */
export const AUDIT_RESOURCE_TYPE_VALUES = [
  "appointment",
  "accompaniment",
  "internal_note",
  "follow_up",
  "request",
  "account",
  "assignment",
  "space",
  "availability",
  "privacy_request",
  "personal_data_export",
  "report",
  "calendar",
  "push_subscription",
  "audit_log",
] as const;
export type AuditResourceType = (typeof AUDIT_RESOURCE_TYPE_VALUES)[number];

/**
 * Acciones extendidas de TI2-176 (accesos relevantes, cambios, exportaciones,
 * eliminaciones y consulta de la propia bitácora).
 */
export const EXTENDED_AUDIT_ACTION_VALUES = [
  // Accesos relevantes
  "accompaniment:read",
  "internal_note:read",
  "follow_up:read",
  "appointment:online_access_read",
  "request:read",
  "privacy_request:read",
  "account:read",
  "report:read",
  "audit:read",
  // Cambios de agenda y seguimiento adicionales
  "appointment:justification_submitted",
  "appointment:justification_reviewed",
  "appointment:online_access_updated",
  "follow_up:saved",
  // Cambios de acompañamientos y asignaciones
  "assignment:granted",
  "assignment:updated",
  "assignment:revoked",
  "accompaniment:status_changed",
  "accompaniment:needs_updated",
  // Cambios de solicitudes de acompañamiento
  "request:created",
  "request:taken",
  "request:released",
  "request:info_requested",
  "request:info_responded",
  "request:accepted",
  "request:closed",
  "request:cancelled",
  "request:referred",
  "request:referral_updated",
  // Cambios de cuentas, espacios y disponibilidad
  "account:enabled",
  "account:revoked",
  "space:created",
  "space:updated",
  "space:status_changed",
  "availability:block_created",
  "availability:block_updated",
  "availability:block_status_changed",
  "availability:exception_created",
  // Cambios de privacidad y umbral de reportes
  "privacy_request:submitted",
  "privacy_request:review_started",
  "privacy_request:resolved",
  "privacy_request:extended",
  "privacy_request:delivery_recorded",
  "report:threshold_updated",
  // Exportaciones y vínculo externo
  "report:exported",
  "personal_data:exported",
  "personal_data:downloaded",
  "calendar:exported",
  "calendar:linked",
  // Eliminaciones y revocaciones de canales/excepciones
  "availability:exception_deleted",
  "push_subscription:activated",
  "push_subscription:deleted",
  "calendar:disconnected",
] as const;

export type ExtendedAuditAction = (typeof EXTENDED_AUDIT_ACTION_VALUES)[number];

/**
 * Unión única de todas las acciones auditables: conserva las cuatro acciones
 * de agenda de TI2-128 y suma las acciones extendidas de TI2-176.
 */
export const AUDIT_ACTION_VALUES = [
  ...APPOINTMENT_AUDIT_ACTION_VALUES,
  ...EXTENDED_AUDIT_ACTION_VALUES,
] as const;
export type AuditAction = (typeof AUDIT_ACTION_VALUES)[number];

/** Resultados de las operaciones extendidas (éxito, acceso permitido, eliminación o rechazo). */
export const EXTENDED_AUDIT_RESULT_VALUES = ["allowed", "succeeded", "deleted", "denied"] as const;
export type ExtendedAuditResult = (typeof EXTENDED_AUDIT_RESULT_VALUES)[number];

/**
 * Unión única de resultados persistibles: conserva los estados de atención
 * de TI2-128 y suma los resultados extendidos de TI2-176.
 */
export const AUDIT_RESULT_VALUES = [
  ...APPOINTMENT_STATUS_VALUES,
  ...EXTENDED_AUDIT_RESULT_VALUES,
] as const;
export type AuditResult = (typeof AUDIT_RESULT_VALUES)[number];

const READ_AUDIT_ACTIONS: ReadonlySet<AuditAction> = new Set([
  "accompaniment:read",
  "internal_note:read",
  "follow_up:read",
  "appointment:online_access_read",
  "request:read",
  "privacy_request:read",
  "account:read",
  "report:read",
  "audit:read",
]);

const EXPORT_AUDIT_ACTIONS: ReadonlySet<AuditAction> = new Set([
  "report:exported",
  "personal_data:exported",
  "personal_data:downloaded",
  "calendar:exported",
]);

const DELETION_AUDIT_ACTIONS: ReadonlySet<AuditAction> = new Set([
  "availability:exception_deleted",
  "push_subscription:deleted",
  "calendar:disconnected",
]);

const APPOINTMENT_LEGACY_ACTIONS: ReadonlySet<string> = new Set(APPOINTMENT_AUDIT_ACTION_VALUES);

const APPOINTMENT_STATUS_SET: ReadonlySet<string> = new Set(APPOINTMENT_STATUS_VALUES);

/** Patrón estricto para referencias opacas: impide colar frases, correos o textos libres. */
const OPAQUE_RESOURCE_ID_PATTERN = /^[A-Za-z0-9:_-]{1,128}$/;

export function isAuditAction(value: string): value is AuditAction {
  return (AUDIT_ACTION_VALUES as readonly string[]).includes(value);
}

export function isAuditResourceType(value: string): value is AuditResourceType {
  return (AUDIT_RESOURCE_TYPE_VALUES as readonly string[]).includes(value);
}

export function isAuditResult(value: string): value is AuditResult {
  return (AUDIT_RESULT_VALUES as readonly string[]).includes(value);
}

export function isAuditActorRole(value: string): value is AuditActorRole {
  return (AUDIT_ACTOR_ROLE_VALUES as readonly string[]).includes(value);
}

export function isAuditCategory(value: string): value is AuditCategory {
  return (AUDIT_CATEGORY_VALUES as readonly string[]).includes(value);
}

export function isAuditOutcome(value: string): value is AuditOutcome {
  return (AUDIT_OUTCOME_VALUES as readonly string[]).includes(value);
}

/** Convierte el resultado persistido en su desenlace binario (`allowed` o `denied`). */
export function auditOutcomeOf(result: AuditResult): AuditOutcome {
  return result === "denied" ? "denied" : "allowed";
}

/** Clasifica un evento por su categoría funcional sin almacenarla duplicada. */
export function auditCategoryOf(action: AuditAction, result: AuditResult): AuditCategory {
  if (result === "denied") {
    return "rejection";
  }
  if (EXPORT_AUDIT_ACTIONS.has(action)) {
    return "export";
  }
  if (DELETION_AUDIT_ACTIONS.has(action) || result === "deleted") {
    return "deletion";
  }
  if (READ_AUDIT_ACTIONS.has(action)) {
    return "access";
  }
  return "change";
}

/**
 * Valida que una referencia de recurso sea un identificador opaco acotado.
 * Si el texto parece libre, contiene espacios o supera el tope, devuelve
 * `undefined` para impedir que se filtre contenido sensible al registro.
 */
export function sanitizeAuditResourceId(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (trimmed === "" || !OPAQUE_RESOURCE_ID_PATTERN.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

/** Entrada para construir un evento extendido de auditoría. */
export interface AuditEventInput {
  readonly action: AuditAction;
  readonly actorId?: string;
  readonly actorRole: AuditActorRole;
  readonly resourceType: AuditResourceType;
  readonly resourceId?: string;
  readonly appointmentId?: string;
  readonly result: AuditResult;
  readonly occurredAt: number;
}

/** Evento de auditoría validado y libre de contenido sensible. */
export interface AuditEvent {
  readonly action: AuditAction;
  readonly actorId?: string;
  readonly actorRole: AuditActorRole;
  readonly resourceType: AuditResourceType;
  readonly resourceId?: string;
  readonly appointmentId?: string;
  readonly result: AuditResult;
  readonly occurredAt: number;
}

/**
 * Construye el evento campo por campo y descarta cualquier propiedad extra
 * (motivos, notas internas, necesidades de acceso, correos o nombres).
 */
export function toAuditEvent(input: AuditEventInput): AuditEvent {
  if (!isAuditAction(input.action)) {
    throw new Error("La acción auditada es desconocida.");
  }
  if (!isAuditActorRole(input.actorRole)) {
    throw new Error("El rol del actor de auditoría es desconocido.");
  }
  if (!isAuditResourceType(input.resourceType)) {
    throw new Error("El tipo de recurso auditado es desconocido.");
  }
  if (!isAuditResult(input.result)) {
    throw new Error("El resultado de auditoría es desconocido.");
  }
  if (!isUsableInstant(input.occurredAt)) {
    throw new Error("El evento de auditoría requiere un instante epoch válido.");
  }

  const actorId =
    input.actorId === undefined || input.actorId.trim() === "" ? undefined : input.actorId.trim();
  if (actorId === undefined && input.actorRole !== "anonymous") {
    throw new Error("Un actor identificado requiere su identificador de cuenta.");
  }
  if (actorId !== undefined && input.actorRole === "anonymous") {
    throw new Error("Un actor anónimo no puede declarar identificador de cuenta.");
  }
  if (actorId !== undefined && !OPAQUE_RESOURCE_ID_PATTERN.test(actorId)) {
    throw new Error("El identificador del actor no tiene formato opaco válido.");
  }

  validateResultCoherence(input.action, input.result);

  const resourceId = sanitizeAuditResourceId(input.resourceId);
  const appointmentId =
    input.resourceType === "appointment" ? sanitizeAuditResourceId(input.appointmentId) : undefined;

  return {
    action: input.action,
    ...(actorId === undefined ? {} : { actorId }),
    actorRole: input.actorRole,
    resourceType: input.resourceType,
    ...(resourceId === undefined ? {} : { resourceId }),
    ...(appointmentId === undefined ? {} : { appointmentId }),
    result: input.result,
    occurredAt: input.occurredAt,
  };
}

function validateResultCoherence(action: AuditAction, result: AuditResult): void {
  if (result === "denied") {
    return;
  }
  if (APPOINTMENT_LEGACY_ACTIONS.has(action)) {
    if (!APPOINTMENT_STATUS_SET.has(result)) {
      throw new Error("El resultado no corresponde a la acción auditada.");
    }
    return;
  }
  if (READ_AUDIT_ACTIONS.has(action)) {
    if (result !== "allowed") {
      throw new Error("Una lectura auditada solo admite resultado permitido o denegado.");
    }
    return;
  }
  if (DELETION_AUDIT_ACTIONS.has(action)) {
    if (result !== "deleted") {
      throw new Error("Una eliminación auditada solo admite resultado eliminado o denegado.");
    }
    return;
  }
  if (EXPORT_AUDIT_ACTIONS.has(action)) {
    if (result !== "allowed" && result !== "succeeded") {
      throw new Error("Una exportación auditada solo admite éxito, permitido o denegado.");
    }
    return;
  }
  if (result !== "succeeded") {
    throw new Error("Un cambio auditado solo admite resultado exitoso o denegado.");
  }
}

/**
 * Normaliza una fila almacenada (incluida una fila heredada de TI2-128 sin
 * `resourceType`, `resourceId` ni `actorRole`) a la proyección pública única.
 */
export interface RawStoredAuditRow {
  readonly id: string;
  readonly action: AuditAction;
  readonly actorId?: string;
  readonly actorRole?: AuditActorRole;
  readonly appointmentId?: string;
  readonly resourceType?: AuditResourceType;
  readonly resourceId?: string;
  readonly result: AuditResult;
  readonly occurredAt: number;
}

/** Proyección pública de un registro de auditoría, sin contenido sensible. */
export interface PublicAuditLogEntry {
  readonly id: string;
  readonly action: AuditAction;
  readonly category: AuditCategory;
  readonly actorId: string | null;
  readonly actorRole: AuditActorRole;
  readonly resourceType: AuditResourceType;
  readonly resourceId: string | null;
  readonly result: AuditResult;
  readonly outcome: AuditOutcome;
  readonly occurredAt: number;
}

/** Convierte una fila persistida (TI2-128 o TI2-176) en la proyección pública. */
export function toPublicAuditLogEntry(
  row: RawStoredAuditRow,
  resolvedActorRole?: Role,
): PublicAuditLogEntry {
  const resourceType: AuditResourceType = row.resourceType ?? "appointment";
  const rawResourceId = row.resourceId ?? row.appointmentId;
  const resourceId = sanitizeAuditResourceId(rawResourceId) ?? null;
  const actorRole: AuditActorRole =
    row.actorRole ?? (row.actorId === undefined ? "anonymous" : (resolvedActorRole ?? "anonymous"));
  return {
    id: row.id,
    action: row.action,
    category: auditCategoryOf(row.action, row.result),
    actorId: row.actorId ?? null,
    actorRole,
    resourceType,
    resourceId,
    result: row.result,
    outcome: auditOutcomeOf(row.result),
    occurredAt: row.occurredAt,
  };
}

/** Filtros validados para la consulta paginada de auditoría. */
export interface ValidatedAuditQueryFilters {
  readonly from?: string;
  readonly to?: string;
  readonly action?: AuditAction;
  readonly category?: AuditCategory;
  readonly resourceType?: AuditResourceType;
  readonly outcome?: AuditOutcome;
  readonly actorRole?: AuditActorRole;
  readonly limit: number;
  readonly cursor: string | null;
}

export type AuditQueryFiltersInput = {
  readonly from?: string;
  readonly to?: string;
  readonly action?: string;
  readonly category?: string;
  readonly resourceType?: string;
  readonly outcome?: string;
  readonly actorRole?: string;
  readonly limit?: number;
  readonly cursor?: string | null;
};

export type AuditFiltersValidationResult =
  | { readonly ok: true; readonly filters: ValidatedAuditQueryFilters }
  | { readonly ok: false; readonly message: string };

function civilDateToDays(date: string): number {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/** Cursor keyset decodificado para paginación descendente de la bitácora. */
export interface AuditCursor {
  readonly occurredAt: number;
  readonly creationTime: number;
  readonly id: string;
}

/** Codifica un cursor keyset opaco a partir de la última fila entregada. */
export function encodeAuditCursor(cursor: AuditCursor): string {
  return `${cursor.occurredAt}|${cursor.creationTime}|${cursor.id}`;
}

/** Decodifica y valida un cursor keyset; devuelve `null` si está mal formado. */
export function parseAuditCursor(raw: string): AuditCursor | null {
  const parts = raw.split("|");
  if (parts.length !== 3) return null;
  const [occurredRaw, creationRaw, idRaw] = parts;
  if (occurredRaw === undefined || creationRaw === undefined || idRaw === undefined) {
    return null;
  }
  const occurredAt = Number(occurredRaw);
  const creationTime = Number(creationRaw);
  const id = idRaw.trim();
  if (!isUsableInstant(occurredAt) || !Number.isFinite(creationTime) || creationTime <= 0) {
    return null;
  }
  if (!OPAQUE_RESOURCE_ID_PATTERN.test(id)) {
    return null;
  }
  return { occurredAt, creationTime, id };
}

/**
 * Valida los filtros y la paginación de la consulta de auditoría.
 * Rechaza fechas inexistentes, rangos invertidos o mayores a 366 días,
 * literales desconocidos, cursores mal formados y límites fuera de `[1, 50]`.
 */
export function validateAuditQueryFilters(
  input: AuditQueryFiltersInput,
): AuditFiltersValidationResult {
  const from = input.from === undefined || input.from.trim() === "" ? undefined : input.from.trim();
  const to = input.to === undefined || input.to.trim() === "" ? undefined : input.to.trim();

  if (from !== undefined && !isValidCivilDate(from)) {
    return {
      ok: false,
      message: "La fecha de inicio debe tener formato válido AAAA-MM-DD.",
    };
  }
  if (to !== undefined && !isValidCivilDate(to)) {
    return {
      ok: false,
      message: "La fecha de término debe tener formato válido AAAA-MM-DD.",
    };
  }
  if (from !== undefined && to !== undefined) {
    if (to < from) {
      return {
        ok: false,
        message: "La fecha de término no puede ser anterior a la fecha de inicio.",
      };
    }
    const inclusiveDays = civilDateToDays(to) - civilDateToDays(from) + 1;
    if (inclusiveDays > AUDIT_MAX_PERIOD_DAYS) {
      return {
        ok: false,
        message: `El periodo consultado no puede superar ${AUDIT_MAX_PERIOD_DAYS} días.`,
      };
    }
  }

  let action: AuditAction | undefined;
  if (input.action !== undefined) {
    if (!isAuditAction(input.action)) {
      return { ok: false, message: "La acción de auditoría indicada no es válida." };
    }
    action = input.action;
  }

  let category: AuditCategory | undefined;
  if (input.category !== undefined) {
    if (!isAuditCategory(input.category)) {
      return { ok: false, message: "La categoría de auditoría indicada no es válida." };
    }
    category = input.category;
  }

  let resourceType: AuditResourceType | undefined;
  if (input.resourceType !== undefined) {
    if (!isAuditResourceType(input.resourceType)) {
      return { ok: false, message: "El tipo de recurso indicado no es válido." };
    }
    resourceType = input.resourceType;
  }

  let outcome: AuditOutcome | undefined;
  if (input.outcome !== undefined) {
    if (!isAuditOutcome(input.outcome)) {
      return { ok: false, message: "El resultado de auditoría indicado no es válido." };
    }
    outcome = input.outcome;
  }

  let actorRole: AuditActorRole | undefined;
  if (input.actorRole !== undefined) {
    if (!isAuditActorRole(input.actorRole)) {
      return { ok: false, message: "El rol del actor indicado no es válido." };
    }
    actorRole = input.actorRole;
  }

  const limit = input.limit ?? AUDIT_PAGE_LIMIT_DEFAULT;
  if (!Number.isInteger(limit) || limit < 1 || limit > AUDIT_PAGE_LIMIT_MAX) {
    return {
      ok: false,
      message: `El tamaño de página debe ser un entero entre 1 y ${AUDIT_PAGE_LIMIT_MAX}.`,
    };
  }

  const cursor =
    input.cursor === undefined || input.cursor === null || input.cursor.trim() === ""
      ? null
      : input.cursor.trim();
  if (cursor !== null && parseAuditCursor(cursor) === null) {
    return {
      ok: false,
      message: "El cursor de paginación de auditoría no es válido.",
    };
  }

  return {
    ok: true,
    filters: {
      ...(from === undefined ? {} : { from }),
      ...(to === undefined ? {} : { to }),
      ...(action === undefined ? {} : { action }),
      ...(category === undefined ? {} : { category }),
      ...(resourceType === undefined ? {} : { resourceType }),
      ...(outcome === undefined ? {} : { outcome }),
      ...(actorRole === undefined ? {} : { actorRole }),
      limit,
      cursor,
    },
  };
}

/** Verifica si una proyección pública cumple los filtros de consulta indicados. */
export function matchesAuditEntryFilters(
  entry: PublicAuditLogEntry,
  filters: Pick<
    ValidatedAuditQueryFilters,
    "action" | "category" | "resourceType" | "outcome" | "actorRole"
  >,
): boolean {
  if (filters.action !== undefined && entry.action !== filters.action) return false;
  if (filters.category !== undefined && entry.category !== filters.category) return false;
  if (filters.resourceType !== undefined && entry.resourceType !== filters.resourceType) {
    return false;
  }
  if (filters.outcome !== undefined && entry.outcome !== filters.outcome) return false;
  if (filters.actorRole !== undefined && entry.actorRole !== filters.actorRole) return false;
  return true;
}

export type { AppointmentAuditAction, AppointmentStatus, Role };
