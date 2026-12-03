import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { recordOperationAudit } from "../application/audit/recorder";
import {
  createSpaceCatalogEntry,
  setSpaceCatalogActive,
  updateSpaceCatalogEntry,
} from "../application/spaces/mutations";
import { SPACE_CATALOG_CONTRACT_VERSION } from "../domain/spaces/space";
import { accompanimentNeedsAtDateReader } from "../infrastructure/accompaniments/repository";
import { futureAppointmentsReader } from "../infrastructure/appointments/repository";
import { auditActorReader, auditEventRecorder } from "../infrastructure/audit/repository";
import { availabilityReader } from "../infrastructure/availability/repository";
import { notificationEventRecorder } from "../infrastructure/notifications/repository";
import {
  compatibilitySpaceSource,
  spaceReader,
  spaceWriter,
} from "../infrastructure/spaces/repository";
import { spaceFieldsShape } from "../infrastructure/validators";
import { privacyAwareAuthorizationReader } from "../infrastructure/privacy/authorization_reader";

/**
 * Operaciones internas de gestión del catálogo de espacios (TI2-148, TI2-176).
 *
 * Devuelven `ApiResult` para que las acciones públicas de `presentation/spaces.ts`
 * persistan los rechazos (`denied`) antes de lanzar `unauthorized`.
 */

const apiErrorValidator = v.object({
  code: v.string(),
  message: v.string(),
});

const spaceContentFields = {
  ...spaceFieldsShape,
  version: v.literal(SPACE_CATALOG_CONTRACT_VERSION),
};

export const managedSpaceValidator = v.object({
  space: v.object({
    id: v.string(),
    ...spaceContentFields,
  }),
  label: v.string(),
  isActive: v.boolean(),
});

const managedSpaceResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: managedSpaceValidator }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

export const createSpace = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    ...spaceContentFields,
  },
  returns: managedSpaceResultValidator,
  handler: async (ctx, { tokenIdentifier, ...fields }) => {
    const result = await createSpaceCatalogEntry(
      privacyAwareAuthorizationReader(ctx),
      { ...spaceReader(ctx), ...spaceWriter(ctx) },
      { tokenIdentifier, ...fields },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier,
          action: "space:created",
          resourceType: "space",
          resourceId: result.data.space.id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

export const updateSpace = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    spaceId: v.string(),
    ...spaceContentFields,
  },
  returns: managedSpaceResultValidator,
  handler: async (ctx, { tokenIdentifier, spaceId, version: _version, ...fields }) => {
    const result = await updateSpaceCatalogEntry(
      privacyAwareAuthorizationReader(ctx),
      { ...spaceReader(ctx), ...spaceWriter(ctx) },
      {
        tokenIdentifier,
        version: SPACE_CATALOG_CONTRACT_VERSION,
        spaceId,
        ...fields,
      },
      {
        future: futureAppointmentsReader(ctx),
        auth: privacyAwareAuthorizationReader(ctx),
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
          action: "space:updated",
          resourceType: "space",
          resourceId: result.data.space.id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

export const setSpaceActive = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    spaceId: v.string(),
    isActive: v.boolean(),
    version: v.literal(SPACE_CATALOG_CONTRACT_VERSION),
  },
  returns: managedSpaceResultValidator,
  handler: async (ctx, { tokenIdentifier, spaceId, isActive }) => {
    const result = await setSpaceCatalogActive(
      privacyAwareAuthorizationReader(ctx),
      { ...spaceReader(ctx), ...spaceWriter(ctx) },
      {
        tokenIdentifier,
        version: SPACE_CATALOG_CONTRACT_VERSION,
        spaceId,
        isActive,
      },
      {
        future: futureAppointmentsReader(ctx),
        auth: privacyAwareAuthorizationReader(ctx),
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
          action: "space:status_changed",
          resourceType: "space",
          resourceId: result.data.space.id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});
