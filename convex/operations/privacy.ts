import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { recordOperationAudit } from "../application/audit/recorder";
import {
  extendPrivacyRequestDeadline as extendPrivacyRequestDeadlineUseCase,
  recordPrivacyResponseDelivery as recordPrivacyResponseDeliveryUseCase,
  resolvePrivacyRequest as resolvePrivacyRequestUseCase,
  startPrivacyRequestReview as startPrivacyRequestReviewUseCase,
  submitPrivacyRequest as submitPrivacyRequestUseCase,
} from "../application/privacy/commands";
import {
  downloadPersonalDataExportUseCase,
  exportPersonalDataUseCase,
} from "../application/privacy/export";
import { auditActorReader, auditEventRecorder } from "../infrastructure/audit/repository";
import { notificationEventRecorder } from "../infrastructure/notifications/repository";
import {
  createPersonalDataExport,
  getPersonalDataExport,
  listAccompanimentRequestsByStudent,
  privacyBlockReader,
  privacyBlockWriter,
  privacyProfileReader,
  privacyRequestReader,
  privacyRequestStore,
} from "../infrastructure/privacy/repository";
import {
  privacyRequestChannelUnion,
  privacyRequestContractVersionLiteral,
  privacyRequestKindUnion,
  privacyRequestStatusUnion,
  privacyResponseDeliveryChannelUnion,
  privacyResponseOutcomeUnion,
  privacyResponseRuleUnion,
  roleUnion,
} from "../infrastructure/validators";

/**
 * Operaciones internas de privacidad y exportación de datos personales
 * (TI2-167, TI2-173, TI2-176).
 *
 * Devuelven `ApiResult` para que las acciones públicas de `presentation/privacy.ts`
 * persistan todo rechazo (`denied`) en `appointmentAuditEvents` antes de lanzar
 * `unauthorized`.
 */

const version = privacyRequestContractVersionLiteral;

const apiErrorValidator = v.object({
  code: v.string(),
  message: v.string(),
});

const extensionValidator = v.object({
  days: v.number(),
  extendedUntilDate: v.string(),
  extendedUntilAt: v.number(),
  extendedAt: v.number(),
  reason: v.string(),
});

const responseValidator = v.object({
  outcome: privacyResponseOutcomeUnion,
  reasons: v.string(),
  respondedAt: v.number(),
  temporaryBlockUntil: v.optional(v.number()),
});

const deliveryReceiptValidator = v.object({
  channel: privacyResponseDeliveryChannelUnion,
  sentAt: v.number(),
  reference: v.string(),
  agencyClaimDueDate: v.string(),
  agencyClaimDueAt: v.number(),
});

const effectValidator = v.union(v.literal("authorized"), v.literal("preserved"));

const privacyRequestBaseFields = {
  id: v.id("privacyRequests"),
  kind: privacyRequestKindUnion,
  status: privacyRequestStatusUnion,
  channel: privacyRequestChannelUnion,
  receivedAt: v.number(),
  receivedDate: v.string(),
  initialDueDate: v.string(),
  initialDueAt: v.number(),
  dueAt: v.number(),
  responseRule: privacyResponseRuleUnion,
  timeZone: v.string(),
  extension: v.optional(extensionValidator),
  statusReason: v.optional(v.string()),
  withdrawnAt: v.optional(v.number()),
  response: v.optional(responseValidator),
  deliveryReceipt: v.optional(deliveryReceiptValidator),
  effect: v.optional(effectValidator),
  version,
};

export const ownPrivacyRequestValidator = v.object({
  ...privacyRequestBaseFields,
  view: v.literal("own"),
});

export const reviewPrivacyRequestValidator = v.object({
  ...privacyRequestBaseFields,
  view: v.literal("review"),
  requesterId: v.id("users"),
  requesterRole: roleUnion,
  responsibleId: v.optional(v.id("users")),
});

export const personalDataExportValidator = v.object({
  exportId: v.id("personalDataExports"),
  exportedAt: v.number(),
  format: v.string(),
  fileName: v.string(),
  content: v.string(),
});

const ownPrivacyRequestResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: ownPrivacyRequestValidator }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

const reviewPrivacyRequestResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: reviewPrivacyRequestValidator }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

const personalDataExportResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: personalDataExportValidator }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

export const submitPrivacyRequest = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    kind: privacyRequestKindUnion,
  },
  returns: ownPrivacyRequestResultValidator,
  handler: async (ctx, args) => {
    const result = await submitPrivacyRequestUseCase(
      {
        profiles: privacyProfileReader(ctx),
        requests: privacyRequestStore(ctx),
        now: Date.now,
      },
      { tokenIdentifier: args.tokenIdentifier, kind: args.kind },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "privacy_request:submitted",
          resourceType: "privacy_request",
          resourceId: result.data.id,
          result: "succeeded",
          occurredAt: result.data.receivedAt,
        },
      );
    }
    return result;
  },
});

export const startPrivacyRequestReview = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    requestId: v.id("privacyRequests"),
  },
  returns: reviewPrivacyRequestResultValidator,
  handler: async (ctx, args) => {
    const result = await startPrivacyRequestReviewUseCase(
      {
        profiles: privacyProfileReader(ctx),
        requests: privacyRequestStore(ctx),
        now: Date.now,
      },
      { tokenIdentifier: args.tokenIdentifier, requestId: args.requestId },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "privacy_request:review_started",
          resourceType: "privacy_request",
          resourceId: result.data.id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

export const resolvePrivacyRequest = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    requestId: v.id("privacyRequests"),
    outcome: privacyResponseOutcomeUnion,
    reasons: v.string(),
    temporaryBlockUntil: v.optional(v.number()),
  },
  returns: reviewPrivacyRequestResultValidator,
  handler: async (ctx, args) => {
    const result = await resolvePrivacyRequestUseCase(
      {
        profiles: privacyProfileReader(ctx),
        requests: privacyRequestStore(ctx),
        now: Date.now,
        notifications: notificationEventRecorder(ctx),
        blocks: privacyBlockWriter(ctx),
      },
      {
        tokenIdentifier: args.tokenIdentifier,
        requestId: args.requestId,
        outcome: args.outcome,
        reasons: args.reasons,
        ...(args.temporaryBlockUntil === undefined
          ? {}
          : { temporaryBlockUntil: args.temporaryBlockUntil }),
      },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "privacy_request:resolved",
          resourceType: "privacy_request",
          resourceId: result.data.id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

export const extendPrivacyRequestDeadline = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    requestId: v.id("privacyRequests"),
    days: v.number(),
    reason: v.string(),
  },
  returns: reviewPrivacyRequestResultValidator,
  handler: async (ctx, args) => {
    const result = await extendPrivacyRequestDeadlineUseCase(
      {
        profiles: privacyProfileReader(ctx),
        requests: privacyRequestStore(ctx),
        now: Date.now,
      },
      {
        tokenIdentifier: args.tokenIdentifier,
        requestId: args.requestId,
        days: args.days,
        reason: args.reason,
      },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "privacy_request:extended",
          resourceType: "privacy_request",
          resourceId: result.data.id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

export const recordPrivacyResponseDelivery = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    requestId: v.id("privacyRequests"),
    channel: privacyResponseDeliveryChannelUnion,
    reference: v.string(),
  },
  returns: reviewPrivacyRequestResultValidator,
  handler: async (ctx, args) => {
    const result = await recordPrivacyResponseDeliveryUseCase(
      {
        profiles: privacyProfileReader(ctx),
        requests: privacyRequestStore(ctx),
        now: Date.now,
      },
      {
        tokenIdentifier: args.tokenIdentifier,
        requestId: args.requestId,
        channel: args.channel,
        reference: args.reference,
      },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "privacy_request:delivery_recorded",
          resourceType: "privacy_request",
          resourceId: result.data.id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

async function runPersonalDataExport(ctx: MutationCtx, tokenIdentifier: string | null) {
  return await exportPersonalDataUseCase(
    {
      profiles: privacyProfileReader(ctx),
      requests: privacyRequestReader(ctx),
      accompanimentRequests: {
        listByStudent: (studentId: Id<"users">) =>
          listAccompanimentRequestsByStudent(ctx, studentId),
      },
      blocks: privacyBlockReader(ctx),
      now: Date.now,
      recordExport: async (input: {
        subjectId: Id<"users">;
        format: string;
        fileName: string;
        content: string;
        exportedAt: number;
      }) =>
        await createPersonalDataExport(ctx, {
          subjectId: input.subjectId,
          format: input.format,
          fileName: input.fileName,
          content: input.content,
          exportedAt: input.exportedAt,
        }),
    },
    { tokenIdentifier },
  );
}

export const exportPersonalData = internalMutation({
  args: { tokenIdentifier: v.union(v.string(), v.null()) },
  returns: personalDataExportResultValidator,
  handler: async (ctx, args) => {
    const result = await runPersonalDataExport(ctx, args.tokenIdentifier);
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "personal_data:exported",
          resourceType: "personal_data_export",
          resourceId: result.data.exportId,
          result: "succeeded",
          occurredAt: result.data.exportedAt,
        },
      );
    }
    return result;
  },
});

export const downloadPersonalData = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    exportId: v.id("personalDataExports"),
  },
  returns: personalDataExportResultValidator,
  handler: async (ctx, args) => {
    const result = await downloadPersonalDataExportUseCase(
      {
        profiles: privacyProfileReader(ctx),
        blocks: privacyBlockReader(ctx),
        now: Date.now,
        getExport: (id: Id<"personalDataExports">) => getPersonalDataExport(ctx, id),
      },
      { tokenIdentifier: args.tokenIdentifier, exportId: args.exportId },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "personal_data:downloaded",
          resourceType: "personal_data_export",
          resourceId: result.data.exportId,
          result: "allowed",
        },
      );
    }
    return result;
  },
});
