import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { recordOperationAudit } from "../application/audit/recorder";
import { saveFollowUpRecord as saveFollowUpRecordUseCase } from "../application/follow_up/commands";
import { appointmentAgendaReader } from "../infrastructure/appointments/repository";
import { auditActorReader, auditEventRecorder } from "../infrastructure/audit/repository";
import { followUpRecorder } from "../infrastructure/follow_up/repository";
import { followUpResponsibleUnion, followUpTaskStatusUnion } from "../infrastructure/validators";
import { privacyAwareAuthorizationReader } from "../infrastructure/privacy/authorization_reader";

/**
 * Operaciones internas de guardado de seguimiento (TI2-146, TI2-176).
 *
 * Devuelve `ApiResult` para que la acción pública `presentation/follow_up.saveFollowUpRecord`
 * persista todo rechazo (`denied`) en `appointmentAuditEvents` antes de lanzar
 * `unauthorized`.
 */

const apiErrorValidator = v.object({
  code: v.string(),
  message: v.string(),
});

const agreementValidator = v.object({ description: v.string() });

const taskValidator = v.object({
  description: v.string(),
  responsible: followUpResponsibleUnion,
  status: followUpTaskStatusUnion,
});

export const saveFollowUpRecord = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    appointmentId: v.string(),
    agreements: v.array(agreementValidator),
    tasks: v.array(taskValidator),
    nextSteps: v.string(),
    suggestedNextAppointmentDate: v.optional(v.string()),
    internalNote: v.optional(v.string()),
  },
  returns: v.union(
    v.object({
      status: v.literal("ok"),
      data: v.object({ appointmentId: v.string() }),
    }),
    v.object({ status: v.literal("error"), error: apiErrorValidator }),
  ),
  handler: async (ctx, { tokenIdentifier, ...content }) => {
    const result = await saveFollowUpRecordUseCase(
      {
        auth: privacyAwareAuthorizationReader(ctx),
        appointments: appointmentAgendaReader(ctx),
        recorder: followUpRecorder(ctx),
      },
      { ...content, tokenIdentifier },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier,
          action: "follow_up:saved",
          resourceType: "follow_up",
          resourceId: result.data.appointmentId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});
