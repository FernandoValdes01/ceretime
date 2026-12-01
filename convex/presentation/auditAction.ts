import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";
import type { AuditAction, AuditResourceType } from "../domain/audit/audit";
import type { ApiResult } from "../domain/errors/api_error";
import { UNAUTHORIZED_ERROR_CODE } from "../domain/errors/api_error";
import { unwrapApiResult } from "./session";

/**
 * Helper de Presentación para acciones auditadas (TI2-176).
 *
 * Una `mutation` de Convex revierte cualquier escritura cuando lanza error, por
 * lo que los rechazos (`unauthorized`) se perderían en rollback. Este helper
 * permite que una `action` pública invoque una operación interna que devuelve
 * `ApiResult`, persista el rechazo en la bitácora de auditoría mediante
 * `internal.operations.audit.recordAuditEvent` en una transacción propia y
 * recién entonces lance `ConvexError({ code: "unauthorized", message: "No autorizado" })`.
 */
export { identityFromTokenIdentifier } from "../application/audit/identity";

export async function unwrapAuditedActionResult<T>(
  ctx: ActionCtx,
  result: ApiResult<T>,
  denial: {
    readonly tokenIdentifier: string | null;
    readonly action: AuditAction;
    readonly resourceType: AuditResourceType;
    readonly resourceId?: string;
    readonly appointmentId?: string;
  },
): Promise<T> {
  if (result.status === "error" && result.error.code === UNAUTHORIZED_ERROR_CODE) {
    const actor = await ctx.runQuery(internal.operations.audit.resolveAuditActor, {
      tokenIdentifier: denial.tokenIdentifier,
    });
    await ctx.runMutation(internal.operations.audit.recordAuditEvent, {
      action: denial.action,
      ...(actor.actorId === undefined ? {} : { actorId: actor.actorId }),
      actorRole: actor.actorRole,
      resourceType: denial.resourceType,
      ...(denial.resourceId === undefined ? {} : { resourceId: denial.resourceId }),
      ...(denial.appointmentId === undefined ? {} : { appointmentId: denial.appointmentId }),
      result: "denied",
      occurredAt: Date.now(),
    });
  }
  return unwrapApiResult(result);
}
