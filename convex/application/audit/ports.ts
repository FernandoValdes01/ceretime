import type {
  AuditAction,
  AuditActorRole,
  AuditCategory,
  AuditContractVersion,
  AuditEventInput,
  AuditOutcome,
  AuditResourceType,
  PublicAuditLogEntry,
} from "../../domain/audit/audit";
import type { AccountStatus, InstitutionalStatus, Role } from "../../domain/identity/roles";

/**
 * Puertos de la capa de Aplicación para auditoría (TI2-176).
 *
 * Aplicación declara las capacidades que necesita y recibe sus adaptadores en
 * Presentación o en operaciones internas. Ningún archivo en
 * `convex/application/audit/` importa de `convex/infrastructure/`.
 */

export interface AuditActorProfile<TUserId extends string = string> {
  readonly id: TUserId;
  readonly role: Role;
  readonly institutionalStatus: InstitutionalStatus;
  readonly accountStatus: AccountStatus;
}

/** Resuelve el perfil mínimo del actor a partir de la identidad del servidor. */
export interface AuditActorReader<TUserId extends string = string> {
  findByTokenIdentifier(tokenIdentifier: string): Promise<AuditActorProfile<TUserId> | null>;
}

/** Registra un evento de auditoría de forma append-only. */
export interface AuditEventRecorder {
  recordAudit(event: AuditEventInput): Promise<void>;
}

/** Consulta paginada y filtrada para el lector de auditoría. */
export interface AuditLogQuery {
  readonly startAt?: number;
  readonly endAt?: number;
  readonly action?: AuditAction;
  readonly category?: AuditCategory;
  readonly resourceType?: AuditResourceType;
  readonly outcome?: AuditOutcome;
  readonly actorRole?: AuditActorRole;
  readonly limit: number;
  readonly cursor: string | null;
}

/** Página de resultados de la bitácora pública de auditoría. */
export interface AuditLogPage {
  readonly items: readonly PublicAuditLogEntry[];
  readonly hasMore: boolean;
  readonly nextCursor: string | null;
  readonly version: AuditContractVersion;
}

/** Lector paginado de la bitácora única (`appointmentAuditEvents`). */
export interface AuditLogReader {
  listAuditEvents(query: AuditLogQuery): Promise<AuditLogPage>;
}

/** Recurso sensible cuyo acceso se evalúa y audita en el servidor. */
export type SensitiveAccessTarget =
  | { readonly kind: "accompaniment"; readonly accompanimentId: string }
  | { readonly kind: "internal_note"; readonly accompanimentId: string }
  | { readonly kind: "follow_up"; readonly appointmentId: string }
  | { readonly kind: "appointment_online_access"; readonly appointmentId: string }
  | { readonly kind: "request"; readonly requestId: string }
  | { readonly kind: "privacy_request"; readonly requestId: string }
  | { readonly kind: "account"; readonly userId: string }
  | { readonly kind: "report" };

/** Decisión verificada en el servidor para un acceso sensible. */
export interface SensitiveAccessDecision {
  readonly allowed: boolean;
  readonly action: AuditAction;
  readonly actorId?: string;
  readonly actorRole: AuditActorRole;
  readonly resourceType: AuditResourceType;
  readonly resourceId?: string;
  readonly appointmentId?: string;
}

/** Evalúa un acceso sensible con las políticas canónicas del backend. */
export interface SensitiveAccessEvaluator {
  evaluate(input: {
    readonly tokenIdentifier: string | null;
    readonly target: SensitiveAccessTarget;
  }): Promise<SensitiveAccessDecision>;
}
