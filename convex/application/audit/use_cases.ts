import {
  toAuditEvent,
  validateAuditQueryFilters,
  type AuditEvent,
  type AuditQueryFiltersInput,
} from "../../domain/audit/audit";
import { canReadAuditLog } from "../../domain/authorization/permissions";
import { AGENDA_TIME_ZONE, civilRangeToInstantRange } from "../../domain/availability/availability";
import {
  AUDIT_FILTERS_INVALID_ERROR_CODE,
  errResult,
  okResult,
  type ApiResult,
  type PublicApiError,
} from "../../domain/errors/api_error";
import { deniedPublicError } from "../authorization/authorize";
import type {
  AuditActorProfile,
  AuditActorReader,
  AuditEventRecorder,
  AuditLogPage,
  AuditLogReader,
  SensitiveAccessDecision,
  SensitiveAccessEvaluator,
  SensitiveAccessTarget,
} from "./ports";

/**
 * Casos de uso de consulta de auditoría por rol y auditoría verificada de
 * accesos relevantes y rechazos (TI2-176).
 *
 * Capa de Aplicación pura: no importa Convex ni Infraestructura. La consulta
 * de la bitácora y la auditoría de accesos sensibles se coordinan desde una
 * acción pública para que todo rechazo quede persistido en una transacción
 * propia antes de devolver `unauthorized` al cliente.
 */

async function resolveActor<TUserId extends string>(
  actors: AuditActorReader<TUserId>,
  tokenIdentifier: string | null,
): Promise<AuditActorProfile<TUserId> | null> {
  if (tokenIdentifier === null || tokenIdentifier.trim() === "") {
    return null;
  }
  return await actors.findByTokenIdentifier(tokenIdentifier);
}

export type EvaluateAuditConsultationInput = AuditQueryFiltersInput & {
  readonly tokenIdentifier: string | null;
};

export type EvaluateAuditConsultationResult =
  | { readonly status: "denied"; readonly denialEvent: AuditEvent }
  | { readonly status: "invalid"; readonly error: PublicApiError }
  | {
      readonly status: "ok";
      readonly page: AuditLogPage;
      readonly accessEvent: AuditEvent | null;
    };

/**
 * Evalúa la consulta paginada de auditoría dentro de una `internalQuery`:
 * decide acceso con `canReadAuditLog`, valida filtros, convierte fechas
 * civiles en `America/Santiago` y lee la página acotada. Si deniega, prepara
 * el evento de rechazo con el actor resuelto en el servidor para que la acción
 * coordinadora lo persista antes de lanzar `unauthorized`.
 */
export async function evaluateAuditConsultationUseCase<TUserId extends string = string>(
  deps: {
    readonly actors: AuditActorReader<TUserId>;
    readonly auditLog: AuditLogReader;
    readonly now: () => number;
  },
  input: EvaluateAuditConsultationInput,
): Promise<EvaluateAuditConsultationResult> {
  const actor = await resolveActor(deps.actors, input.tokenIdentifier);
  if (actor === null || !canReadAuditLog(actor)) {
    return {
      status: "denied",
      denialEvent: toAuditEvent({
        action: "audit:read",
        ...(actor === null ? {} : { actorId: actor.id }),
        actorRole: actor === null ? "anonymous" : actor.role,
        resourceType: "audit_log",
        result: "denied",
        occurredAt: deps.now(),
      }),
    };
  }

  const validated = validateAuditQueryFilters(input);
  if (!validated.ok) {
    return {
      status: "invalid",
      error: {
        code: AUDIT_FILTERS_INVALID_ERROR_CODE,
        message: validated.message,
      },
    };
  }

  const { filters } = validated;
  const startAt =
    filters.from === undefined
      ? undefined
      : civilRangeToInstantRange({
          from: filters.from,
          to: filters.from,
          timeZone: AGENDA_TIME_ZONE,
        }).startAt;
  const endAt =
    filters.to === undefined
      ? undefined
      : civilRangeToInstantRange({
          from: filters.to,
          to: filters.to,
          timeZone: AGENDA_TIME_ZONE,
        }).endAt;

  const page = await deps.auditLog.listAuditEvents({
    ...(startAt === undefined ? {} : { startAt }),
    ...(endAt === undefined ? {} : { endAt }),
    ...(filters.action === undefined ? {} : { action: filters.action }),
    ...(filters.category === undefined ? {} : { category: filters.category }),
    ...(filters.resourceType === undefined ? {} : { resourceType: filters.resourceType }),
    ...(filters.outcome === undefined ? {} : { outcome: filters.outcome }),
    ...(filters.actorRole === undefined ? {} : { actorRole: filters.actorRole }),
    limit: filters.limit,
    cursor: filters.cursor,
  });

  // Se registra la consulta al abrir la primera página para evitar duplicar un
  // evento de lectura en cada paginación de la misma consulta.
  const accessEvent =
    filters.cursor === null
      ? toAuditEvent({
          action: "audit:read",
          actorId: actor.id,
          actorRole: actor.role,
          resourceType: "audit_log",
          result: "allowed",
          occurredAt: deps.now(),
        })
      : null;

  return { status: "ok", page, accessEvent };
}

/**
 * Coordina la consulta paginada desde la acción pública: persiste el rechazo
 * en una transacción independiente antes de responder `unauthorized`, o
 * persiste el acceso permitido y entrega la página al Administrador vigente.
 */
export async function coordinateAuditConsultationUseCase<
  TInput extends EvaluateAuditConsultationInput = EvaluateAuditConsultationInput,
>(
  deps: {
    readonly evaluate: (input: TInput) => Promise<EvaluateAuditConsultationResult>;
    readonly audit: AuditEventRecorder;
  },
  input: TInput,
): Promise<ApiResult<AuditLogPage>> {
  const evaluated = await deps.evaluate(input);
  if (evaluated.status === "denied") {
    await deps.audit.recordAudit(evaluated.denialEvent);
    return errResult(deniedPublicError());
  }
  if (evaluated.status === "invalid") {
    return errResult(evaluated.error);
  }
  if (evaluated.accessEvent !== null) {
    await deps.audit.recordAudit(evaluated.accessEvent);
  }
  return okResult(evaluated.page);
}

/**
 * Coordina la auditoría verificada en servidor de un acceso relevante (o su
 * rechazo): evalúa las políticas canónicas reales del backend, persiste el
 * evento (`allowed` o `denied`) en una transacción propia y responde
 * `unauthorized` cuando fue denegado.
 */
export async function coordinateSensitiveAccessAuditUseCase(
  deps: {
    readonly evaluator: SensitiveAccessEvaluator;
    readonly audit: AuditEventRecorder;
    readonly now: () => number;
  },
  input: {
    readonly tokenIdentifier: string | null;
    readonly target: SensitiveAccessTarget;
  },
): Promise<ApiResult<{ readonly recorded: true }>> {
  const decision: SensitiveAccessDecision = await deps.evaluator.evaluate(input);
  await deps.audit.recordAudit(
    toAuditEvent({
      action: decision.action,
      ...(decision.actorId === undefined ? {} : { actorId: decision.actorId }),
      actorRole: decision.actorRole,
      resourceType: decision.resourceType,
      ...(decision.resourceId === undefined ? {} : { resourceId: decision.resourceId }),
      ...(decision.appointmentId === undefined ? {} : { appointmentId: decision.appointmentId }),
      result: decision.allowed ? "allowed" : "denied",
      occurredAt: deps.now(),
    }),
  );
  if (!decision.allowed) {
    return errResult(deniedPublicError());
  }
  return okResult({ recorded: true as const });
}
