import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import { UNAUTHORIZED_ERROR_CODE } from "../domain/errors/api_error";
import { internalMutation, internalQuery, type MutationCtx } from "../_generated/server";
import {
  assignAccompaniment,
  revokeAccompaniment,
  revokeAllInternAccess as revokeAllInternAccessUseCase,
  updateAccompanimentAssignment,
  type AssignmentScheduler,
} from "../application/accompaniments/commands";
import { updateAccompanimentNeeds as updateAccompanimentNeedsUseCase } from "../application/accompaniments/needs";
import { getInternalNotesUseCase } from "../application/accompaniments/queries";
import {
  closeAccompaniment as closeAccompanimentUseCase,
  pauseAccompaniment as pauseAccompanimentUseCase,
  reactivateAccompaniment as reactivateAccompanimentUseCase,
} from "../application/accompaniments/status";
import { recordOperationAudit } from "../application/audit/recorder";
import {
  accompanimentAssignmentStore,
  accompanimentNeedsAtDateReader,
  accompanimentNeedsWriter,
  accompanimentReadStore,
  accompanimentStatusWriter,
} from "../infrastructure/accompaniments/repository";
import {
  appointmentTransitionRepository,
  futureAppointmentsReader,
  pendingAppointmentsReader,
} from "../infrastructure/appointments/repository";
import {
  appointmentAuditRecorder,
  auditActorReader,
  auditEventRecorder,
} from "../infrastructure/audit/repository";
import { availabilityReader } from "../infrastructure/availability/repository";
import { calendarSyncScheduler } from "../infrastructure/calendar/sync_scheduler";
import { notificationEventRecorder } from "../infrastructure/notifications/repository";
import { compatibilitySpaceSource } from "../infrastructure/spaces/repository";
import { accompanimentStatusUnion, assignmentRoleUnion } from "../infrastructure/validators";
import { identityFromTokenIdentifier } from "../application/audit/identity";
import { privacyAwareAuthorizationReader } from "../infrastructure/privacy/authorization_reader";

/**
 * Operaciones internas de lectura auditada de notas internas (TI2-176).
 *
 * Permite que la acción pública `presentation/accompaniments.getInternalNotes`
 * evalúe la autorización canónica y persista tanto accesos permitidos
 * (`allowed`) como rechazos (`denied`) antes de devolver los datos o lanzar
 * `unauthorized`.
 */

const internalNoteValidator = v.object({
  _id: v.id("followUpNotes"),
  accompanimentId: v.id("accompaniments"),
  body: v.string(),
});

export const readInternalNotes = internalQuery({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    accompanimentId: v.id("accompaniments"),
    paginationOpts: paginationOptsValidator,
  },
  returns: v.union(
    v.object({
      status: v.literal("ok"),
      data: paginationResultValidator(internalNoteValidator),
    }),
    v.object({ status: v.literal("denied") }),
  ),
  handler: async (ctx, args) => {
    const identity =
      args.tokenIdentifier === null
        ? null
        : { tokenIdentifier: args.tokenIdentifier, subject: "", issuer: "" };
    try {
      const page = await getInternalNotesUseCase(accompanimentReadStore(ctx), identity, {
        accompanimentId: args.accompanimentId,
        paginationOpts: args.paginationOpts,
      });
      return { status: "ok" as const, data: page };
    } catch {
      return { status: "denied" as const };
    }
  },
});

/**
 * Operaciones internas auditadas de acompañamientos (TI2-176).
 *
 * Devuelven `ApiResult` para que las acciones públicas de
 * `presentation/accompaniments` persistan todo rechazo (`denied`) en
 * `appointmentAuditEvents` antes de lanzar `unauthorized`. El éxito registra su
 * evento en la misma transacción que el cambio.
 */

const apiErrorValidator = v.object({ code: v.string(), message: v.string() });

function schedulingFor(ctx: MutationCtx): AssignmentScheduler {
  return {
    scheduleExpiry: async (input) => {
      await ctx.scheduler.runAt(
        input.validUntil,
        internal.operations.assignments.expireAssignment,
        input,
      );
    },
  };
}

const auditedAssignmentResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: v.id("accompanimentAssignments") }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

const auditedRevocationResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: v.union(v.number(), v.null()) }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

const auditedStatusResultValidator = v.union(
  v.object({
    status: v.literal("ok"),
    data: v.object({
      accompanimentId: v.id("accompaniments"),
      status: accompanimentStatusUnion,
    }),
  }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

const auditedClosureResultValidator = v.union(
  v.object({
    status: v.literal("ok"),
    data: v.object({
      accompanimentId: v.id("accompaniments"),
      status: accompanimentStatusUnion,
      cancelledAppointments: v.number(),
    }),
  }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

const auditedNeedsResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: v.null() }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

/** Asigna un acompañamiento y audita `assignment:granted`. */
export const assignAccompanimentAccess = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    accompanimentId: v.id("accompaniments"),
    userId: v.id("users"),
    assignedRole: assignmentRoleUnion,
    validFrom: v.optional(v.number()),
    validUntil: v.optional(v.number()),
  },
  returns: auditedAssignmentResultValidator,
  handler: async (ctx, args) => {
    const { tokenIdentifier, accompanimentId, userId, assignedRole, validFrom, validUntil } = args;
    const result = await assignAccompaniment(
      accompanimentAssignmentStore(ctx),
      identityFromTokenIdentifier(tokenIdentifier),
      { accompanimentId, userId, assignedRole },
      { validFrom, validUntil },
      { schedule: schedulingFor(ctx) },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier,
          action: "assignment:granted",
          resourceType: "assignment",
          resourceId: result.data,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Modifica la vigencia de una asignación y audita `assignment:updated`. */
export const updateAccompanimentAccess = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    accompanimentId: v.id("accompaniments"),
    userId: v.id("users"),
    assignedRole: assignmentRoleUnion,
    validFrom: v.optional(v.union(v.number(), v.null())),
    validUntil: v.optional(v.union(v.number(), v.null())),
  },
  returns: auditedAssignmentResultValidator,
  handler: async (ctx, args) => {
    const { tokenIdentifier, accompanimentId, userId, assignedRole, validFrom, validUntil } = args;
    const result = await updateAccompanimentAssignment(
      accompanimentAssignmentStore(ctx),
      identityFromTokenIdentifier(tokenIdentifier),
      { accompanimentId, userId, assignedRole },
      { validFrom, validUntil },
      { schedule: schedulingFor(ctx) },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier,
          action: "assignment:updated",
          resourceType: "assignment",
          resourceId: result.data,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Retira el acceso asignado y audita `assignment:revoked` solo si había una fila activa. */
export const revokeAccompanimentAccess = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    accompanimentId: v.id("accompaniments"),
    userId: v.id("users"),
    assignedRole: assignmentRoleUnion,
  },
  returns: auditedRevocationResultValidator,
  handler: async (ctx, args) => {
    const result = await revokeAccompaniment(
      accompanimentAssignmentStore(ctx),
      identityFromTokenIdentifier(args.tokenIdentifier),
      {
        accompanimentId: args.accompanimentId,
        userId: args.userId,
        assignedRole: args.assignedRole,
      },
    );
    if (result.status === "ok" && result.data !== null) {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "assignment:revoked",
          resourceType: "assignment",
          resourceId: args.accompanimentId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/**
 * Retira todos los accesos de un Practicante en los acompañamientos a cargo de
 * quien llama y audita `assignment:revoked` por cada acompañamiento.
 */
export const revokeAllInternAccess = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    userId: v.id("users"),
  },
  returns: v.union(
    v.object({
      status: v.literal("ok"),
      data: v.object({ revokedAccompanimentIds: v.array(v.id("accompaniments")) }),
    }),
    v.object({ status: v.literal("error"), error: apiErrorValidator }),
  ),
  handler: async (ctx, args) => {
    const result = await revokeAllInternAccessUseCase(
      accompanimentAssignmentStore(ctx),
      identityFromTokenIdentifier(args.tokenIdentifier),
      { userId: args.userId },
    );
    if (result.status === "error") {
      // Un conflicto puede llegar después de retirar otros acompañamientos:
      // lanzarlo revierte la mutación entera en vez de dejar un retiro parcial
      // informado como error. La denegación se devuelve para que la acción la
      // audite; el caso de uso la decide antes de escribir.
      if (result.error.code !== UNAUTHORIZED_ERROR_CODE) {
        throw new ConvexError({ code: result.error.code, message: result.error.message });
      }
      return result;
    }
    for (const accompanimentId of result.data.revokedAccompanimentIds) {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "assignment:revoked",
          resourceType: "assignment",
          resourceId: accompanimentId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Pausa un acompañamiento activo y audita `accompaniment:status_changed`. */
export const pauseAccompaniment = internalMutation({
  args: { tokenIdentifier: v.union(v.string(), v.null()), accompanimentId: v.id("accompaniments") },
  returns: auditedStatusResultValidator,
  handler: async (ctx, { tokenIdentifier, accompanimentId }) => {
    const result = await pauseAccompanimentUseCase(
      {
        auth: privacyAwareAuthorizationReader(ctx),
        accompaniments: accompanimentStatusWriter(ctx),
      },
      { tokenIdentifier, accompanimentId },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier,
          action: "accompaniment:status_changed",
          resourceType: "accompaniment",
          resourceId: accompanimentId,
          result: "succeeded",
        },
      );
    }
    return result.status === "ok"
      ? { status: "ok" as const, data: { accompanimentId, status: result.data.status } }
      : result;
  },
});

/** Reactiva un acompañamiento en pausa y audita `accompaniment:status_changed`. */
export const reactivateAccompaniment = internalMutation({
  args: { tokenIdentifier: v.union(v.string(), v.null()), accompanimentId: v.id("accompaniments") },
  returns: auditedStatusResultValidator,
  handler: async (ctx, { tokenIdentifier, accompanimentId }) => {
    const result = await reactivateAccompanimentUseCase(
      {
        auth: privacyAwareAuthorizationReader(ctx),
        accompaniments: accompanimentStatusWriter(ctx),
      },
      { tokenIdentifier, accompanimentId },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier,
          action: "accompaniment:status_changed",
          resourceType: "accompaniment",
          resourceId: accompanimentId,
          result: "succeeded",
        },
      );
    }
    return result.status === "ok"
      ? { status: "ok" as const, data: { accompanimentId, status: result.data.status } }
      : result;
  },
});

/** Cierra un acompañamiento y audita `accompaniment:status_changed`. */
export const closeAccompaniment = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    accompanimentId: v.id("accompaniments"),
    reason: v.optional(v.string()),
  },
  returns: auditedClosureResultValidator,
  handler: async (ctx, { tokenIdentifier, accompanimentId, reason }) => {
    const result = await closeAccompanimentUseCase(
      {
        auth: privacyAwareAuthorizationReader(ctx),
        accompaniments: accompanimentStatusWriter(ctx),
        appointments: pendingAppointmentsReader(ctx),
        persister: appointmentTransitionRepository(ctx).persister,
        audit: appointmentAuditRecorder(ctx),
        notifications: notificationEventRecorder(ctx),
        calendarSync: calendarSyncScheduler(ctx),
      },
      {
        tokenIdentifier,
        accompanimentId,
        ...(reason === undefined ? {} : { reason }),
      },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier,
          action: "accompaniment:status_changed",
          resourceType: "accompaniment",
          resourceId: accompanimentId,
          result: "succeeded",
        },
      );
    }
    return result.status === "ok"
      ? {
          status: "ok" as const,
          data: {
            accompanimentId,
            status: result.data.status,
            cancelledAppointments: result.data.cancelledAppointments,
          },
        }
      : result;
  },
});

/** Actualiza las necesidades de acceso y audita `accompaniment:needs_updated`. */
export const updateAccompanimentNeeds = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    accompanimentId: v.id("accompaniments"),
    accessNeeds: v.string(),
  },
  returns: auditedNeedsResultValidator,
  handler: async (ctx, { tokenIdentifier, accompanimentId, accessNeeds }) => {
    const result = await updateAccompanimentNeedsUseCase(
      privacyAwareAuthorizationReader(ctx),
      accompanimentNeedsWriter(ctx),
      { tokenIdentifier, accompanimentId, accessNeeds },
      {
        future: futureAppointmentsReader(ctx),
        availability: availabilityReader(ctx),
        needs: accompanimentNeedsAtDateReader(ctx),
        compatibility: compatibilitySpaceSource(ctx),
        notifications: notificationEventRecorder(ctx),
      },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier,
          action: "accompaniment:needs_updated",
          resourceType: "accompaniment",
          resourceId: accompanimentId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});
