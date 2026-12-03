import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { recordOperationAudit } from "../application/audit/recorder";
import {
  publishAvailabilityBlock,
  publishAvailabilityException,
  removeAvailabilityException,
  setAvailabilityBlockActive,
  updateAvailabilityBlock,
} from "../application/availability/availability";
import { AVAILABILITY_CONTRACT_VERSION } from "../domain/availability/availability";
import { accompanimentNeedsAtDateReader } from "../infrastructure/accompaniments/repository";
import { futureAppointmentsReader } from "../infrastructure/appointments/repository";
import { auditActorReader, auditEventRecorder } from "../infrastructure/audit/repository";
import { availabilityReader, availabilityWriter } from "../infrastructure/availability/repository";
import { notificationEventRecorder } from "../infrastructure/notifications/repository";
import { compatibilitySpaceSource } from "../infrastructure/spaces/repository";
import { availabilityExceptionKindUnion, modalityUnion } from "../infrastructure/validators";
import { privacyAwareAuthorizationReader } from "../infrastructure/privacy/authorization_reader";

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

const windowFields = {
  startMinute: v.number(),
  endMinute: v.number(),
  slotMinutes: v.number(),
  modality: modalityUnion,
  spaceId: v.optional(v.string()),
};

const blockFields = { ...windowFields, weekday: v.number() };

const version = v.literal(AVAILABILITY_CONTRACT_VERSION);

const auditedBlockResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: v.object({ blockId: v.string() }) }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

const auditedExceptionResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: v.object({ exceptionId: v.string() }) }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

const auditedNullResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: v.null() }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

/** Publica un bloque semanal propio y audita `availability:block_created`. */
export const publishBlock = internalMutation({
  args: { tokenIdentifier: v.union(v.string(), v.null()), ...blockFields, version },
  returns: auditedBlockResultValidator,
  handler: async (ctx, { tokenIdentifier, version: _version, ...block }) => {
    const result = await publishAvailabilityBlock(
      privacyAwareAuthorizationReader(ctx),
      availabilityWriter(ctx),
      { tokenIdentifier, block },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier,
          action: "availability:block_created",
          resourceType: "availability",
          resourceId: result.data.blockId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Reemplaza la ventana de un bloque propio y audita `availability:block_updated`. */
export const updateBlock = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    blockId: v.string(),
    ...blockFields,
    version,
  },
  returns: auditedNullResultValidator,
  handler: async (ctx, { tokenIdentifier, blockId, version: _version, ...block }) => {
    const result = await updateAvailabilityBlock(
      privacyAwareAuthorizationReader(ctx),
      { ...availabilityReader(ctx), ...availabilityWriter(ctx) },
      { tokenIdentifier, blockId, block },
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
          tokenIdentifier,
          action: "availability:block_updated",
          resourceType: "availability",
          resourceId: blockId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Retira o reactiva un bloque propio y audita `availability:block_status_changed`. */
export const setBlockActive = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    blockId: v.string(),
    isActive: v.boolean(),
    version,
  },
  returns: auditedNullResultValidator,
  handler: async (ctx, { tokenIdentifier, blockId, isActive, version: _version }) => {
    const result = await setAvailabilityBlockActive(
      privacyAwareAuthorizationReader(ctx),
      { ...availabilityReader(ctx), ...availabilityWriter(ctx) },
      { tokenIdentifier, blockId, isActive },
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
          tokenIdentifier,
          action: "availability:block_status_changed",
          resourceType: "availability",
          resourceId: blockId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Publica una excepción propia y audita `availability:exception_created`. */
export const publishException = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    date: v.string(),
    kind: availabilityExceptionKindUnion,
    blockId: v.optional(v.string()),
    windows: v.optional(v.array(v.object(windowFields))),
    version,
  },
  returns: auditedExceptionResultValidator,
  handler: async (ctx, { tokenIdentifier, version: _version, ...exception }) => {
    const result = await publishAvailabilityException(
      privacyAwareAuthorizationReader(ctx),
      { ...availabilityReader(ctx), ...availabilityWriter(ctx) },
      { tokenIdentifier, exception },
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
          tokenIdentifier,
          action: "availability:exception_created",
          resourceType: "availability",
          resourceId: result.data.exceptionId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});
