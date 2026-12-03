import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import { getSpaceCatalogEntry } from "../application/spaces/mutations";
import {
  listInactiveSpaceCatalogUseCase,
  listSpaceCatalogUseCase,
} from "../application/spaces/queries";
import { action, query } from "../_generated/server";
import { SPACE_CATALOG_CONTRACT_VERSION } from "../domain/spaces/space";
import { spaceCatalogReader, spaceReader } from "../infrastructure/spaces/repository";
import { spaceFieldsShape } from "../infrastructure/validators";
import { unwrapAuditedActionResult } from "./auditAction";
import { unwrapApiResult as unwrap } from "./session";
import { privacyAwareAuthorizationReader } from "../infrastructure/privacy/authorization_reader";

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

type PublicManagedSpace = Infer<typeof managedSpaceValidator>;

/** Crea una sala vigente con su resumen legible y su vigencia. */
export const createSpace = action({
  args: { ...spaceFields },
  returns: managedSpaceValidator,
  handler: async (ctx, args): Promise<PublicManagedSpace> => {
    const identity = await ctx.auth.getUserIdentity();
    const tokenIdentifier = identity?.tokenIdentifier ?? null;
    const result = await ctx.runMutation(internal.operations.spaces.createSpace, {
      tokenIdentifier,
      ...args,
    });
    return await unwrapAuditedActionResult(ctx, result, {
      tokenIdentifier,
      action: "space:created",
      resourceType: "space",
    });
  },
});

/** Reemplaza los campos de una sala sin cambiar su vigencia. */
export const updateSpace = action({
  args: { spaceId: v.string(), ...spaceFields },
  returns: managedSpaceValidator,
  handler: async (ctx, { spaceId, version: _version, ...fields }): Promise<PublicManagedSpace> => {
    const identity = await ctx.auth.getUserIdentity();
    const tokenIdentifier = identity?.tokenIdentifier ?? null;
    const result = await ctx.runMutation(internal.operations.spaces.updateSpace, {
      tokenIdentifier,
      spaceId,
      version: SPACE_CATALOG_CONTRACT_VERSION,
      ...fields,
    });
    return await unwrapAuditedActionResult(ctx, result, {
      tokenIdentifier,
      action: "space:updated",
      resourceType: "space",
    });
  },
});

/** Retira o reactiva una sala sin borrarla, avisando a futuras afectadas. */
export const setSpaceActive = action({
  args: {
    spaceId: v.string(),
    isActive: v.boolean(),
    version: v.literal(SPACE_CATALOG_CONTRACT_VERSION),
  },
  returns: managedSpaceValidator,
  handler: async (ctx, { spaceId, isActive }): Promise<PublicManagedSpace> => {
    const identity = await ctx.auth.getUserIdentity();
    const tokenIdentifier = identity?.tokenIdentifier ?? null;
    const result = await ctx.runMutation(internal.operations.spaces.setSpaceActive, {
      tokenIdentifier,
      spaceId,
      isActive,
      version: SPACE_CATALOG_CONTRACT_VERSION,
    });
    return await unwrapAuditedActionResult(ctx, result, {
      tokenIdentifier,
      action: "space:status_changed",
      resourceType: "space",
    });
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
