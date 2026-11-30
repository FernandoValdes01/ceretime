import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { recordOperationAudit } from "../application/audit/recorder";
import { removeAvailabilityException } from "../application/availability/availability";
import { accompanimentNeedsAtDateReader } from "../infrastructure/accompaniments/repository";
import { futureAppointmentsReader } from "../infrastructure/appointments/repository";
import { auditActorReader, auditEventRecorder } from "../infrastructure/audit/repository";
import { availabilityReader, availabilityWriter } from "../infrastructure/availability/repository";
import { notificationEventRecorder } from "../infrastructure/notifications/repository";
import { compatibilitySpaceSource } from "../infrastructure/spaces/repository";
import { privacyAwareAuthorizationReader } from "../presentation/privacyAuthorization";

/**
 * Operaciones internas de eliminación de disponibilidad (TI2-176).
 *
 * Devuelve `ApiResult` para que la acción pública `presentation/availability.removeException`
 * persista todo rechazo (`denied`) en `appointmentAuditEvents` antes de lanzar
 * `unauthorized`.
 */

const apiErrorValidator = v.object({
  code: v.string(),
  message: v.string(),
});

/** Retira una excepción propia y registra `availability:exception_deleted` en la misma transacción. */
export const removeException = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    exceptionId: v.string(),
  },
  returns: v.union(
    v.object({ status: v.literal("ok"), data: v.null() }),
    v.object({ status: v.literal("error"), error: apiErrorValidator }),
  ),
  handler: async (ctx, args) => {
    const result = await removeAvailabilityException(
      privacyAwareAuthorizationReader(ctx),
      { ...availabilityReader(ctx), ...availabilityWriter(ctx) },
      { tokenIdentifier: args.tokenIdentifier, exceptionId: args.exceptionId },
      {
        future: futureAppointmentsReader(ctx),
        needs: accompanimentNeedsAtDateReader(ctx),
        compatibility: compatibilitySpaceSource(ctx),
        notifications: notificationEventRecorder(ctx),
      },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "availability:exception_deleted",
          resourceType: "availability",
          resourceId: args.exceptionId,
          result: "deleted",
        },
      );
    }
    return result;
  },
});
