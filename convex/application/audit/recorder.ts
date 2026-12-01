import {
  toAuditEvent,
  type AuditAction,
  type AuditResourceType,
  type AuditResult,
} from "../../domain/audit/audit";
import type { AuditActorReader, AuditEventRecorder } from "./ports";

/**
 * Helper de la capa de Aplicación para registrar auditoría de operaciones
 * exitosas dentro de la misma transacción de la mutation (TI2-176).
 *
 * Resuelve el actor y su rol desde `tokenIdentifier` mediante `AuditActorReader`
 * (sin importar Infraestructura), valida el evento con `toAuditEvent` y lo
 * entrega a `AuditEventRecorder`. Si la escritura falla, aborta la mutation
 * completa para que el cambio no quede sin su registro de auditoría.
 */
export async function recordOperationAudit<TUserId extends string>(
  deps: {
    readonly actors: AuditActorReader<TUserId>;
    readonly audit: AuditEventRecorder;
    readonly now: () => number;
  },
  input: {
    readonly tokenIdentifier: string | null;
    readonly action: AuditAction;
    readonly resourceType: AuditResourceType;
    readonly resourceId?: string;
    readonly appointmentId?: string;
    readonly result: AuditResult;
    readonly occurredAt?: number;
  },
): Promise<void> {
  const token = input.tokenIdentifier?.trim() ?? "";
  const actor = token === "" ? null : await deps.actors.findByTokenIdentifier(token);
  const occurredAt = input.occurredAt ?? deps.now();

  await deps.audit.recordAudit(
    toAuditEvent({
      action: input.action,
      ...(actor === null ? {} : { actorId: actor.id }),
      actorRole: actor === null ? "anonymous" : actor.role,
      resourceType: input.resourceType,
      ...(input.resourceId === undefined ? {} : { resourceId: input.resourceId }),
      ...(input.appointmentId === undefined ? {} : { appointmentId: input.appointmentId }),
      result: input.result,
      occurredAt,
    }),
  );
}
