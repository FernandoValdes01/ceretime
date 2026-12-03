import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import type { SensitiveAccessDecision } from "../application/audit/ports";
import { evaluateAuditConsultationUseCase } from "../application/audit/use_cases";
import {
  authorizeAccompanimentRead,
  authorizeInternalNoteRead,
} from "../application/authorization/authorize";
import { getOnlineAccess as getOnlineAccessUseCase } from "../application/appointments/online_access";
import { getFollowUpRecord as getFollowUpRecordUseCase } from "../application/follow_up/queries";
import { getPrivacyRequest as getPrivacyRequestUseCase } from "../application/privacy/queries";
import { getRequestDetailUseCase } from "../application/requests/queries";
import { canReadAccount, canReadAggregateReports } from "../domain/authorization/permissions";
import { resultingAccompanimentReader } from "../infrastructure/accompaniments/repository";
import {
  appointmentAgendaReader,
  onlineAccessReader,
} from "../infrastructure/appointments/repository";
import {
  auditActorReader,
  auditLogReader,
  recordAuditEvent as recordAuditEventRow,
} from "../infrastructure/audit/repository";
import { followUpRecordReader } from "../infrastructure/follow_up/repository";
import { privacyProfileReader, privacyRequestReader } from "../infrastructure/privacy/repository";
import { activeRequestViewerReader, requestReader } from "../infrastructure/requests/repository";
import {
  auditActionUnion,
  auditActorRoleUnion,
  auditCategoryUnion,
  auditContractVersionLiteral,
  auditOutcomeUnion,
  auditResourceTypeUnion,
  auditResultUnion,
} from "../infrastructure/validators";
import { privacyAwareAuthorizationReader } from "../infrastructure/privacy/authorization_reader";

/**
 * Operaciones internas de la bitácora de auditoría (TI2-176).
 *
 * Puente `internal*` usado exclusivamente por acciones del borde de
 * Presentación (`presentation/audit.ts`, `presentation/appointments.ts`,
 * `presentation/calendar.ts`): una acción pública no accede a `ctx.db` y
 * necesita una transacción independiente para persistir rechazos antes de
 * lanzar `unauthorized`, además de leer la bitácora paginada.
 *
 * Estrictamente append-only: no expone funciones para editar ni borrar filas.
 */

const auditEventInputShape = {
  action: auditActionUnion,
  actorId: v.optional(v.string()),
  actorRole: auditActorRoleUnion,
  resourceType: auditResourceTypeUnion,
  resourceId: v.optional(v.string()),
  appointmentId: v.optional(v.string()),
  result: auditResultUnion,
  occurredAt: v.number(),
};

const auditLogEntryValidator = v.object({
  id: v.string(),
  action: auditActionUnion,
  category: auditCategoryUnion,
  actorId: v.union(v.string(), v.null()),
  actorRole: auditActorRoleUnion,
  resourceType: auditResourceTypeUnion,
  resourceId: v.union(v.string(), v.null()),
  result: auditResultUnion,
  outcome: auditOutcomeUnion,
  occurredAt: v.number(),
});

const auditLogPageValidator = v.object({
  items: v.array(auditLogEntryValidator),
  hasMore: v.boolean(),
  nextCursor: v.union(v.string(), v.null()),
  version: auditContractVersionLiteral,
});

const auditEventObjectValidator = v.object(auditEventInputShape);

/** Persiste un evento validado de auditoría en su propia transacción append-only. */
export const recordAuditEvent = internalMutation({
  args: auditEventInputShape,
  returns: v.id("appointmentAuditEvents"),
  handler: async (ctx, args) => {
    return await recordAuditEventRow(ctx, args);
  },
});

/** Resuelve el actor mínimo (`actorId` y `actorRole`) a partir de la identidad del servidor. */
export const resolveAuditActor = internalQuery({
  args: { tokenIdentifier: v.union(v.string(), v.null()) },
  returns: v.object({
    actorId: v.optional(v.string()),
    actorRole: auditActorRoleUnion,
  }),
  handler: async (ctx, args) => {
    const token = args.tokenIdentifier?.trim() ?? "";
    if (token === "") {
      return { actorRole: "anonymous" as const };
    }
    const actor = await auditActorReader(ctx).findByTokenIdentifier(token);
    if (actor === null) {
      return { actorRole: "anonymous" as const };
    }
    return {
      actorId: actor.id,
      actorRole: actor.role,
    };
  },
});

/** Evalúa permisos, filtros y consulta paginada de la bitácora sin escribir. */
export const evaluateAuditConsultation = internalQuery({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    from: v.optional(v.string()),
    to: v.optional(v.string()),
    action: v.optional(auditActionUnion),
    category: v.optional(auditCategoryUnion),
    resourceType: v.optional(auditResourceTypeUnion),
    outcome: v.optional(auditOutcomeUnion),
    actorRole: v.optional(auditActorRoleUnion),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  returns: v.union(
    v.object({
      status: v.literal("denied"),
      denialEvent: auditEventObjectValidator,
    }),
    v.object({
      status: v.literal("invalid"),
      error: v.object({ code: v.string(), message: v.string() }),
    }),
    v.object({
      status: v.literal("ok"),
      page: auditLogPageValidator,
      accessEvent: v.union(auditEventObjectValidator, v.null()),
    }),
  ),
  handler: async (ctx, args) => {
    const evaluated = await evaluateAuditConsultationUseCase(
      {
        actors: auditActorReader(ctx),
        auditLog: auditLogReader(ctx),
        now: Date.now,
      },
      args,
    );
    if (evaluated.status !== "ok") {
      return evaluated;
    }
    return {
      status: "ok" as const,
      page: { ...evaluated.page, items: [...evaluated.page.items] },
      accessEvent: evaluated.accessEvent,
    };
  },
});

export const sensitiveAccessTargetValidator = v.union(
  v.object({ kind: v.literal("accompaniment"), accompanimentId: v.string() }),
  v.object({ kind: v.literal("internal_note"), accompanimentId: v.string() }),
  v.object({ kind: v.literal("follow_up"), appointmentId: v.string() }),
  v.object({ kind: v.literal("appointment_online_access"), appointmentId: v.string() }),
  v.object({ kind: v.literal("request"), requestId: v.string() }),
  v.object({ kind: v.literal("privacy_request"), requestId: v.string() }),
  v.object({ kind: v.literal("account"), userId: v.string() }),
  v.object({ kind: v.literal("report") }),
);

const sensitiveAccessDecisionValidator = v.object({
  allowed: v.boolean(),
  action: auditActionUnion,
  actorId: v.optional(v.string()),
  actorRole: auditActorRoleUnion,
  resourceType: auditResourceTypeUnion,
  resourceId: v.optional(v.string()),
  appointmentId: v.optional(v.string()),
});

/**
 * Evalúa un acceso sensible contra las políticas canónicas reales del backend.
 * Nunca acepta identificadores libres ni confía en el resultado que declare el
 * cliente: normaliza el ID contra la tabla real y solo lo registra si existe.
 */
export const evaluateSensitiveAccess = internalQuery({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    target: sensitiveAccessTargetValidator,
  },
  returns: sensitiveAccessDecisionValidator,
  handler: async (ctx, args): Promise<SensitiveAccessDecision> => {
    const token = args.tokenIdentifier?.trim() ?? "";
    const actor = token === "" ? null : await auditActorReader(ctx).findByTokenIdentifier(token);
    const actorMeta =
      actor === null
        ? { actorRole: "anonymous" as const }
        : { actorId: actor.id, actorRole: actor.role };

    switch (args.target.kind) {
      case "accompaniment": {
        const normalizedId = ctx.db.normalizeId("accompaniments", args.target.accompanimentId);
        const doc = normalizedId === null ? null : await ctx.db.get(normalizedId);
        let allowed = false;
        if (actor !== null && normalizedId !== null && doc !== null) {
          const auth = privacyAwareAuthorizationReader(ctx);
          const assignments = await auth.findActiveAssignments(normalizedId, actor.id);
          allowed =
            authorizeAccompanimentRead({
              profile: {
                _id: actor.id,
                role: actor.role,
                institutionalStatus: actor.institutionalStatus,
                accountStatus: actor.accountStatus,
              },
              accompaniment: { _id: doc._id, studentId: doc.studentId },
              assignments,
            }) !== null;
        }
        return {
          allowed,
          action: "accompaniment:read",
          ...actorMeta,
          resourceType: "accompaniment",
          ...(doc === null ? {} : { resourceId: doc._id }),
        };
      }

      case "internal_note": {
        const normalizedId = ctx.db.normalizeId("accompaniments", args.target.accompanimentId);
        const doc = normalizedId === null ? null : await ctx.db.get(normalizedId);
        let allowed = false;
        if (actor !== null && normalizedId !== null && doc !== null) {
          const auth = privacyAwareAuthorizationReader(ctx);
          const assignments = await auth.findActiveAssignments(normalizedId, actor.id);
          allowed = authorizeInternalNoteRead({
            profile: {
              _id: actor.id,
              role: actor.role,
              institutionalStatus: actor.institutionalStatus,
              accountStatus: actor.accountStatus,
            },
            accompaniment: { _id: doc._id, studentId: doc.studentId },
            assignments,
          });
        }
        return {
          allowed,
          action: "internal_note:read",
          ...actorMeta,
          resourceType: "internal_note",
          ...(doc === null ? {} : { resourceId: doc._id }),
        };
      }

      case "follow_up": {
        const normalizedId = ctx.db.normalizeId("appointments", args.target.appointmentId);
        const doc = normalizedId === null ? null : await ctx.db.get(normalizedId);
        let allowed = false;
        if (actor !== null && doc !== null) {
          const result = await getFollowUpRecordUseCase(
            {
              auth: privacyAwareAuthorizationReader(ctx),
              appointments: appointmentAgendaReader(ctx),
              followUp: followUpRecordReader(ctx),
            },
            { appointmentId: doc._id, tokenIdentifier: args.tokenIdentifier },
          );
          allowed = result.status === "ok";
        }
        return {
          allowed,
          action: "follow_up:read",
          ...actorMeta,
          resourceType: "follow_up",
          ...(doc === null ? {} : { resourceId: doc._id }),
        };
      }

      case "appointment_online_access": {
        const normalizedId = ctx.db.normalizeId("appointments", args.target.appointmentId);
        const doc = normalizedId === null ? null : await ctx.db.get(normalizedId);
        let allowed = false;
        if (actor !== null && doc !== null) {
          const result = await getOnlineAccessUseCase(
            {
              auth: privacyAwareAuthorizationReader(ctx),
              appointments: onlineAccessReader(ctx),
            },
            { tokenIdentifier: args.tokenIdentifier, appointmentId: doc._id },
          );
          allowed = result.status === "ok";
        }
        return {
          allowed,
          action: "appointment:online_access_read",
          ...actorMeta,
          resourceType: "appointment",
          ...(doc === null ? {} : { resourceId: doc._id, appointmentId: doc._id }),
        };
      }

      case "request": {
        const normalizedId = ctx.db.normalizeId("requests", args.target.requestId);
        const doc = normalizedId === null ? null : await ctx.db.get(normalizedId);
        let allowed = false;
        if (actor !== null && doc !== null) {
          const result = await getRequestDetailUseCase(
            {
              viewers: activeRequestViewerReader(ctx),
              requests: requestReader(ctx),
              accompaniments: resultingAccompanimentReader(ctx),
            },
            { tokenIdentifier: args.tokenIdentifier, requestId: doc._id },
          );
          allowed = result.status === "ok";
        }
        return {
          allowed,
          action: "request:read",
          ...actorMeta,
          resourceType: "request",
          ...(doc === null ? {} : { resourceId: doc._id }),
        };
      }

      case "privacy_request": {
        const normalizedId = ctx.db.normalizeId("privacyRequests", args.target.requestId);
        const doc = normalizedId === null ? null : await ctx.db.get(normalizedId);
        let allowed = false;
        if (actor !== null && doc !== null) {
          const result = await getPrivacyRequestUseCase(
            {
              profiles: privacyProfileReader(ctx),
              requests: privacyRequestReader(ctx),
            },
            { tokenIdentifier: args.tokenIdentifier, requestId: doc._id },
          );
          allowed = result.status === "ok";
        }
        return {
          allowed,
          action: "privacy_request:read",
          ...actorMeta,
          resourceType: "privacy_request",
          ...(doc === null ? {} : { resourceId: doc._id }),
        };
      }

      case "account": {
        const normalizedId = ctx.db.normalizeId("users", args.target.userId);
        const doc = normalizedId === null ? null : await ctx.db.get(normalizedId);
        const allowed =
          actor !== null &&
          canReadAccount(actor) &&
          doc !== null &&
          (doc.role === "professional" || doc.role === "admin");
        return {
          allowed,
          action: "account:read",
          ...actorMeta,
          resourceType: "account",
          ...(doc === null ? {} : { resourceId: doc._id }),
        };
      }

      case "report": {
        const allowed = actor !== null && canReadAggregateReports(actor);
        return {
          allowed,
          action: "report:read",
          ...actorMeta,
          resourceType: "report",
        };
      }
    }
  },
});
