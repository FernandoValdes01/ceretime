import { v } from "convex/values";
import { recordOperationAudit } from "../application/audit/recorder";
import {
  createSpaceCatalogEntry,
  getSpaceCatalogEntry,
  setSpaceCatalogActive,
  updateSpaceCatalogEntry,
} from "../application/spaces/mutations";
import {
  listInactiveSpaceCatalogUseCase,
  listSpaceCatalogUseCase,
} from "../application/spaces/queries";
import { mutation, query } from "../_generated/server";
import { SPACE_CATALOG_CONTRACT_VERSION } from "../domain/spaces/space";
import { accompanimentNeedsAtDateReader } from "../infrastructure/accompaniments/repository";
import { futureAppointmentsReader } from "../infrastructure/appointments/repository";
import { auditActorReader, auditEventRecorder } from "../infrastructure/audit/repository";
import { availabilityReader } from "../infrastructure/availability/repository";
import { notificationEventRecorder } from "../infrastructure/notifications/repository";
import {
  compatibilitySpaceSource,
  spaceCatalogReader,
  spaceReader,
  spaceWriter,
} from "../infrastructure/spaces/repository";
import { spaceFieldsShape } from "../infrastructure/validators";
import { unwrapApiResult as unwrap } from "./session";
import { privacyAwareAuthorizationReader } from "./privacyAuthorization";

/**
 * Borde de Presentación: catálogo de espacios con autorización en Backend (TI2-99).
 *
 * Adaptador delgado bajo `api.presentation.spaces`: valida la entrada,
 * resuelve la identidad en el servidor con `ctx.auth.getUserIdentity()` y
 * delega en Aplicación, que autoriza por cuenta vigente y lee el catálogo
 * vigente con Infraestructura. Nunca acepta un `userId` del cliente como
 * prueba ni toca `ctx.db` directamente.
 *
 * Toda denegación (sin identidad, sin perfil o cuenta inhabilitada)
 * responde con el mismo error genérico, sin exponer el motivo. El listado se
 * pagina: nunca se trunca en silencio.
 */

const spaceContentFields = {
  ...spaceFieldsShape,
  version: v.literal(SPACE_CATALOG_CONTRACT_VERSION),
};

const spaceValidator = v.object({
  id: v.id("spaces"),
  ...spaceContentFields,
});

const managedSpaceValidator = v.object({
  space: v.object({
    id: v.string(),
    ...spaceContentFields,
  }),
  label: v.string(),
  isActive: v.boolean(),
});

const spaceFields = { ...spaceContentFields };

const spaceCatalogPageValidator = v.object({
  items: v.array(spaceValidator),
  hasMore: v.boolean(),
  nextCursor: v.union(v.string(), v.null()),
  version: v.literal(SPACE_CATALOG_CONTRACT_VERSION),
});

/**
 * Lista el catálogo de espacios que puede ver el solicitante, paginado.
 * Basta una cuenta vigente de cualquier rol; el resto recibe denegación.
 */
export const listSpaces = query({
  args: {
    limit: v.number(),
    cursor: v.optional(v.string()),
    version: v.literal(SPACE_CATALOG_CONTRACT_VERSION),
  },
  returns: spaceCatalogPageValidator,
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    return await listSpaceCatalogUseCase(
      privacyAwareAuthorizationReader(ctx),
      spaceCatalogReader(ctx),
      {
        tokenIdentifier: identity?.tokenIdentifier ?? null,
        ...args,
      },
    );
  },
});

/**
 * Gestión del catálogo de espacios (TI2-148): solo administración vigente.
 *
 * Adaptadores delgados: validan la forma del contrato v1, resuelven la
 * identidad en el servidor y delegan en Aplicación con los adaptadores de
 * Infraestructura. No tocan `ctx.db` ni aceptan `userId` del cliente. Los
 * errores usan `throwPublicApiError`: `unauthorized` sin motivo ni
 * existencia y `conflict` para el duplicado lógico, sin borrar historial.
 */

/** Crea una sala vigente con su resumen legible y su vigencia. */
export const createSpace = mutation({
  args: { ...spaceFields },
  returns: managedSpaceValidator,
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    const created = unwrap(
      await createSpaceCatalogEntry(
        privacyAwareAuthorizationReader(ctx),
        { ...spaceReader(ctx), ...spaceWriter(ctx) },
        {
          tokenIdentifier: identity?.tokenIdentifier ?? null,
          ...args,
        },
      ),
    );
    await recordOperationAudit(
      { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
      {
        tokenIdentifier: identity?.tokenIdentifier ?? null,
        action: "space:created",
        resourceType: "space",
        resourceId: created.space.id,
        result: "succeeded",
      },
    );
    return created;
  },
});

/** Reemplaza los campos de una sala sin cambiar su vigencia. */
export const updateSpace = mutation({
  args: { spaceId: v.string(), ...spaceFields },
  returns: managedSpaceValidator,
  handler: async (ctx, { spaceId, version: _version, ...fields }) => {
    const identity = await ctx.auth.getUserIdentity();
    const updated = unwrap(
      await updateSpaceCatalogEntry(
        privacyAwareAuthorizationReader(ctx),
        { ...spaceReader(ctx), ...spaceWriter(ctx) },
        {
          tokenIdentifier: identity?.tokenIdentifier ?? null,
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
      ),
    );
    await recordOperationAudit(
      { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
      {
        tokenIdentifier: identity?.tokenIdentifier ?? null,
        action: "space:updated",
        resourceType: "space",
        resourceId: updated.space.id,
        result: "succeeded",
      },
    );
    return updated;
  },
});

/** Retira o reactiva una sala sin borrarla, avisando a futuras afectadas. */
export const setSpaceActive = mutation({
  args: {
    spaceId: v.string(),
    isActive: v.boolean(),
    version: v.literal(SPACE_CATALOG_CONTRACT_VERSION),
  },
  returns: managedSpaceValidator,
  handler: async (ctx, { spaceId, isActive }) => {
    const identity = await ctx.auth.getUserIdentity();
    const updated = unwrap(
      await setSpaceCatalogActive(
        privacyAwareAuthorizationReader(ctx),
        { ...spaceReader(ctx), ...spaceWriter(ctx) },
        {
          tokenIdentifier: identity?.tokenIdentifier ?? null,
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
      ),
    );
    await recordOperationAudit(
      { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
      {
        tokenIdentifier: identity?.tokenIdentifier ?? null,
        action: "space:status_changed",
        resourceType: "space",
        resourceId: updated.space.id,
        result: "succeeded",
      },
    );
    return updated;
  },
});

/** Consulta una sala por id, vigente o retirada. Solo administración. */
export const getSpace = query({
  args: { spaceId: v.string(), version: v.literal(SPACE_CATALOG_CONTRACT_VERSION) },
  returns: managedSpaceValidator,
  handler: async (ctx, { spaceId }) => {
    const identity = await ctx.auth.getUserIdentity();
    return unwrap(
      await getSpaceCatalogEntry(privacyAwareAuthorizationReader(ctx), spaceReader(ctx), {
        tokenIdentifier: identity?.tokenIdentifier ?? null,
        version: SPACE_CATALOG_CONTRACT_VERSION,
        spaceId,
      }),
    );
  },
});

/**
 * Lista las salas retiradas para Administración (TI2-156, nota TI2-169).
 * Solo administración; permite reactivar desde la Web en el siguiente módulo.
 */
export const listInactiveSpaces = query({
  args: {
    limit: v.number(),
    cursor: v.optional(v.string()),
    version: v.literal(SPACE_CATALOG_CONTRACT_VERSION),
  },
  returns: spaceCatalogPageValidator,
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    return unwrap(
      await listInactiveSpaceCatalogUseCase(
        privacyAwareAuthorizationReader(ctx),
        spaceCatalogReader(ctx),
        {
          tokenIdentifier: identity?.tokenIdentifier ?? null,
          ...args,
        },
      ),
    );
  },
});
