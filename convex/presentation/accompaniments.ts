import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v, type Infer } from "convex/values";
import type { Id } from "../_generated/dataModel";
import {
  getAccompanimentDetail,
  getAccompanimentStudentAvailability as getAccompanimentStudentAvailabilityUseCase,
  listAssignedAccompanimentsUseCase,
  listOwnedAccompanimentsUseCase,
} from "../application/accompaniments/queries";
import { listAccompanimentProfessionals as listAccompanimentProfessionalsUseCase } from "../application/accompaniments/professionals";
import { listAccompanimentInterns as listAccompanimentInternsUseCase } from "../application/accompaniments/interns";
import { previewAccompanimentClosure } from "../application/accompaniments/status";
import { action, query } from "../_generated/server";
import { internal } from "../_generated/api";
import { unauthorizedError } from "../domain/errors/api_error";
import {
  accompanimentInternsReader,
  accompanimentProfessionalsReader,
  accompanimentReadStore,
} from "../infrastructure/accompaniments/repository";
import { pendingAppointmentsReader } from "../infrastructure/appointments/repository";
import {
  accompanimentStatusUnion,
  assignmentRoleUnion,
  generalAvailabilityValidator,
} from "../infrastructure/validators";
import { unwrapAuditedActionResult } from "./auditAction";
import { unwrapApiResult } from "./session";
import { privacyAwareAuthorizationReader } from "../infrastructure/privacy/authorization_reader";

/**
 * Borde de Presentación: acompañamientos con autorización en Backend (S2)
 * más gestión de practicantes y cuenta de prueba por el profesional (TI2-140).
 *
 * Adaptador delgado: valida la entrada, resuelve la identidad en el servidor
 * con `ctx.auth.getUserIdentity()` y delega en Aplicación, que carga el
 * perfil y los datos con Infraestructura y decide con Dominio. Nunca acepta
 * un `userId` del cliente como prueba ni toca `ctx.db` directamente.
 *
 * Toda denegación (sin identidad, sin perfil, cuenta inhabilitada, fuera de
 * alcance, acompañamiento inexistente o acceso general de Administrador)
 * responde con el mismo error genérico, sin exponer el motivo ni la
 * existencia del recurso. Los listados se paginan: nunca se truncan en
 * silencio. La gestión (asignar, modificar vigencia, revocar) la realiza el
 * profesional de personal autorizado sobre el mismo acompañamiento y registra
 * actor y fecha; la lectura exige cuenta habilitada y asignación activa y
 * vigente, y el practicante nunca escribe ni ve notas internas.
 */

const fullAccompanimentValidator = v.object({
  _id: v.id("accompaniments"),
  studentId: v.id("users"),
  status: accompanimentStatusUnion,
  objective: v.string(),
  accessNeeds: v.string(),
  // Código de referencia de la coordinación por canal oficial (TI2-144, TI2-183).
  referenceCode: v.string(),
  // Solicitud aceptada que lo abrió (TI2-183); falta si no nació de una.
  requestId: v.optional(v.id("requests")),
  view: v.literal("full"),
});

/** Vista completa reutilizable: la apertura por aceptación (TI2-24) la devuelve. */
export const acceptedAccompanimentValidator = fullAccompanimentValidator;

const minimizedAccompanimentValidator = v.object({
  _id: v.id("accompaniments"),
  status: accompanimentStatusUnion,
  objective: v.string(),
  view: v.literal("minimized"),
});

const accompanimentViewValidator = v.union(
  fullAccompanimentValidator,
  minimizedAccompanimentValidator,
);

const internalNoteValidator = v.object({
  _id: v.id("followUpNotes"),
  accompanimentId: v.id("accompaniments"),
  body: v.string(),
});

const assignedListValidator = v.object({
  items: v.array(accompanimentViewValidator),
  hasMore: v.boolean(),
  lastId: v.union(v.id("accompaniments"), v.null()),
});

/**
 * Lee un acompañamiento con vista completa o minimizada según el rol.
 * El Administrador siempre recibe denegación, sin acceso general.
 */
export const getAccompaniment = query({
  // Texto y no `v.id`: un id mal formado de una URL recibe la misma denegación que uno inexistente.
  args: { accompanimentId: v.string() },
  returns: accompanimentViewValidator,
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    return await getAccompanimentDetail(accompanimentReadStore(ctx), identity, args);
  },
});

/**
 * Disponibilidad general que el Estudiante indicó en la solicitud de origen,
 * para coordinar una atención. Solo quien recibe la vista completa del
 * acompañamiento; el resto recibe la denegación genérica. `null` si no hay
 * solicitud de origen o no trae el dato.
 */
export const getAccompanimentStudentAvailability = query({
  args: { accompanimentId: v.string() },
  returns: v.union(generalAvailabilityValidator, v.null()),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    return await getAccompanimentStudentAvailabilityUseCase(
      accompanimentReadStore(ctx),
      identity,
      args,
    );
  },
});

/**
 * Lista los acompañamientos propios del Estudiante, paginado. `status`
 * opcional filtra antes de paginar (TI4-84); sin él no cambia nada.
 * Cualquier otro rol recibe denegación.
 */
export const listOwnedAccompaniments = query({
  args: { paginationOpts: paginationOptsValidator, status: v.optional(accompanimentStatusUnion) },
  returns: paginationResultValidator(accompanimentViewValidator),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    return await listOwnedAccompanimentsUseCase(accompanimentReadStore(ctx), identity, args);
  },
});

/**
 * Lista los acompañamientos asignados al Profesional o Practicante con
 * paginación keyset sobre el acompañamiento. Estudiante y Administrador
 * reciben denegación.
 */
export const listAssignedAccompaniments = query({
  args: {
    limit: v.number(),
    after: v.optional(v.id("accompaniments")),
  },
  returns: assignedListValidator,
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    return await listAssignedAccompanimentsUseCase(accompanimentReadStore(ctx), identity, args);
  },
});

/**
 * Profesionales asignados al acompañamiento y los que se le pueden asignar,
 * con su nombre (TI2-165). Solo el profesional de personal asignado; el
 * cambio se hace con `assignAccompanimentAccess` y `revokeAccompanimentAccess`.
 */
export const listAccompanimentProfessionals = query({
  args: { accompanimentId: v.id("accompaniments") },
  returns: v.object({
    assigned: v.array(
      v.object({
        userId: v.id("users"),
        fullName: v.string(),
        assignedAt: v.optional(v.number()),
        isCaller: v.boolean(),
        removable: v.boolean(),
      }),
    ),
    assignable: v.array(v.object({ userId: v.id("users"), fullName: v.string() })),
    assignableComplete: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    const result = unwrapApiResult(
      await listAccompanimentProfessionalsUseCase(accompanimentProfessionalsReader(ctx), {
        tokenIdentifier: identity?.tokenIdentifier ?? null,
        accompanimentId: args.accompanimentId,
      }),
    );
    return {
      ...result,
      assigned: [...result.assigned],
      assignable: [...result.assignable],
    };
  },
});

/**
 * Practicantes asignados al acompañamiento y los que se le pueden asignar,
 * con su nombre y su vigencia acordada (TI2-170). Solo el profesional de
 * personal asignado; el cambio se hace con `assignAccompanimentAccess`,
 * `updateAccompanimentAccess` y `revokeAccompanimentAccess`.
 */
export const listAccompanimentInterns = query({
  args: { accompanimentId: v.id("accompaniments") },
  returns: v.object({
    assigned: v.array(
      v.object({
        userId: v.id("users"),
        fullName: v.string(),
        assignedAt: v.optional(v.number()),
        validFrom: v.optional(v.number()),
        validUntil: v.optional(v.number()),
      }),
    ),
    assignable: v.array(v.object({ userId: v.id("users"), fullName: v.string() })),
    assignableComplete: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    const result = unwrapApiResult(
      await listAccompanimentInternsUseCase(accompanimentInternsReader(ctx), {
        tokenIdentifier: identity?.tokenIdentifier ?? null,
        accompanimentId: args.accompanimentId,
      }),
    );
    return {
      ...result,
      assigned: [...result.assigned],
      assignable: [...result.assignable],
    };
  },
});

const internalNotesPageValidator = paginationResultValidator(internalNoteValidator);
type PublicInternalNotesPage = Infer<typeof internalNotesPageValidator>;

/**
 * Lee notas internas breves, paginadas, y audita en el servidor tanto los
 * accesos permitidos (`allowed`) como los rechazos (`denied`) (TI2-176). Solo
 * Profesional con asignación activa. Estudiante, Practicante y Administrador
 * siempre reciben denegación.
 */
export const getInternalNotes = action({
  args: { accompanimentId: v.id("accompaniments"), paginationOpts: paginationOptsValidator },
  returns: internalNotesPageValidator,
  handler: async (ctx, args): Promise<PublicInternalNotesPage> => {
    const identity = await ctx.auth.getUserIdentity();
    const tokenIdentifier = identity?.tokenIdentifier ?? null;
    const outcome = await ctx.runQuery(internal.operations.accompaniments.readInternalNotes, {
      tokenIdentifier,
      accompanimentId: args.accompanimentId,
      paginationOpts: args.paginationOpts,
    });
    const actor = await ctx.runQuery(internal.operations.audit.resolveAuditActor, {
      tokenIdentifier,
    });
    if (outcome.status === "denied") {
      await ctx.runMutation(internal.operations.audit.recordAuditEvent, {
        action: "internal_note:read",
        ...(actor.actorId === undefined ? {} : { actorId: actor.actorId }),
        actorRole: actor.actorRole,
        resourceType: "internal_note",
        result: "denied",
        occurredAt: Date.now(),
      });
      return unwrapApiResult({ status: "error", error: unauthorizedError() });
    }
    await ctx.runMutation(internal.operations.audit.recordAuditEvent, {
      action: "internal_note:read",
      ...(actor.actorId === undefined ? {} : { actorId: actor.actorId }),
      actorRole: actor.actorRole,
      resourceType: "internal_note",
      resourceId: args.accompanimentId,
      result: "allowed",
      occurredAt: Date.now(),
    });
    return outcome.data;
  },
});

/**
 * Asigna un acompañamiento a un practicante, a una cuenta de prueba o a otro
 * profesional (TI2-140).
 *
 * Solo el profesional de personal autorizado sobre el mismo acompañamiento
 * concede, con la cuenta objetivo habilitada y vigente y alcance en todos los
 * casos. Los errores usan el contrato común de TI2-88: `unauthorized` genérico
 * (sin identidad, perfil, vigencia, alcance o existencia), `conflict` ante rol
 * distinto o fila duplicada, y `assignment_fields_invalid` ante vigencia
 * incoherente.
 */
export const assignAccompanimentAccess = action({
  args: {
    accompanimentId: v.id("accompaniments"),
    userId: v.id("users"),
    assignedRole: assignmentRoleUnion,
    validFrom: v.optional(v.number()),
    validUntil: v.optional(v.number()),
  },
  returns: v.id("accompanimentAssignments"),
  handler: async (ctx, args): Promise<Id<"accompanimentAssignments">> => {
    const tokenIdentifier = (await ctx.auth.getUserIdentity())?.tokenIdentifier ?? null;
    const result = await ctx.runMutation(
      internal.operations.accompaniments.assignAccompanimentAccess,
      {
        tokenIdentifier,
        accompanimentId: args.accompanimentId,
        userId: args.userId,
        assignedRole: args.assignedRole,
        ...(args.validFrom === undefined ? {} : { validFrom: args.validFrom }),
        ...(args.validUntil === undefined ? {} : { validUntil: args.validUntil }),
      },
    );
    return await unwrapAuditedActionResult(ctx, result, {
      tokenIdentifier,
      action: "assignment:granted",
      resourceType: "assignment",
    });
  },
});

/**
 * Modifica la vigencia acordada de una asignación activa (TI2-140).
 *
 * Solo el profesional de personal autorizado sobre el mismo acompañamiento
 * modifica. `null` quita el extremo y deja la asignación sin esa cota;
 * omitido conserva el valor actual. `unauthorized` genérico ante permiso,
 * alcance, existencia o fila inactiva; `conflict` ante rol distinto y
 * `assignment_fields_invalid` ante ventana incoherente.
 */
export const updateAccompanimentAccess = action({
  args: {
    accompanimentId: v.id("accompaniments"),
    userId: v.id("users"),
    assignedRole: assignmentRoleUnion,
    validFrom: v.optional(v.union(v.number(), v.null())),
    validUntil: v.optional(v.union(v.number(), v.null())),
  },
  returns: v.id("accompanimentAssignments"),
  handler: async (ctx, args): Promise<Id<"accompanimentAssignments">> => {
    const tokenIdentifier = (await ctx.auth.getUserIdentity())?.tokenIdentifier ?? null;
    const result = await ctx.runMutation(
      internal.operations.accompaniments.updateAccompanimentAccess,
      {
        tokenIdentifier,
        accompanimentId: args.accompanimentId,
        userId: args.userId,
        assignedRole: args.assignedRole,
        ...(args.validFrom === undefined ? {} : { validFrom: args.validFrom }),
        ...(args.validUntil === undefined ? {} : { validUntil: args.validUntil }),
      },
    );
    return await unwrapAuditedActionResult(ctx, result, {
      tokenIdentifier,
      action: "assignment:updated",
      resourceType: "assignment",
    });
  },
});

/**
 * Retira el acceso asignado a un practicante, a una cuenta de prueba o a otro
 * profesional (TI2-140).
 *
 * Solo el profesional de personal autorizado sobre el mismo acompañamiento
 * retira, aunque el objetivo haya perdido habilitación. Es idempotente y
 * corta las nuevas consultas aunque se conserve el enlace.
 */
export const revokeAccompanimentAccess = action({
  args: {
    accompanimentId: v.id("accompaniments"),
    userId: v.id("users"),
    assignedRole: assignmentRoleUnion,
  },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, args): Promise<number | null> => {
    const tokenIdentifier = (await ctx.auth.getUserIdentity())?.tokenIdentifier ?? null;
    const result = await ctx.runMutation(
      internal.operations.accompaniments.revokeAccompanimentAccess,
      {
        tokenIdentifier,
        accompanimentId: args.accompanimentId,
        userId: args.userId,
        assignedRole: args.assignedRole,
      },
    );
    return await unwrapAuditedActionResult(ctx, result, {
      tokenIdentifier,
      action: "assignment:revoked",
      resourceType: "assignment",
      resourceId: args.accompanimentId,
    });
  },
});

/**
 * Retira de una vez todos los accesos de un Practicante (RF-39) en los
 * acompañamientos donde quien llama tiene asignación profesional activa; los
 * de otros profesionales se conservan. Devuelve cuántos acompañamientos
 * perdieron el acceso. `unauthorized` sin permiso; `conflict` si el usuario no
 * es practicante o tiene más accesos de los que se retiran de una vez.
 */
export const revokeAllInternAccess = action({
  args: { userId: v.id("users") },
  returns: v.object({ revokedCount: v.number() }),
  handler: async (ctx, args): Promise<{ revokedCount: number }> => {
    const tokenIdentifier = (await ctx.auth.getUserIdentity())?.tokenIdentifier ?? null;
    const result = await ctx.runMutation(internal.operations.accompaniments.revokeAllInternAccess, {
      tokenIdentifier,
      userId: args.userId,
    });
    const revoked = await unwrapAuditedActionResult(ctx, result, {
      tokenIdentifier,
      action: "assignment:revoked",
      resourceType: "assignment",
    });
    return { revokedCount: revoked.revokedAccompanimentIds.length };
  },
});

const statusChangeArgs = {
  accompanimentId: v.id("accompaniments"),
};

const statusChangeResultValidator = v.object({
  accompanimentId: v.id("accompaniments"),
  status: accompanimentStatusUnion,
});

/**
 * Pausa un acompañamiento activo (TI2-152).
 *
 * Solo el Profesional vigente con asignación activa. Las atenciones
 * existentes se mantienen, pero mientras dure la pausa no se reservan,
 * cancelan ni cambian, ni se registra su resultado. No recibe motivo: el MER
 * no lo guarda. `unauthorized` genérico sin permiso o ante un acompañamiento
 * ajeno o inexistente; `conflict` si no está activo.
 */
export const pauseAccompaniment = action({
  args: statusChangeArgs,
  returns: statusChangeResultValidator,
  handler: async (ctx, { accompanimentId }): Promise<Infer<typeof statusChangeResultValidator>> => {
    const tokenIdentifier = (await ctx.auth.getUserIdentity())?.tokenIdentifier ?? null;
    const result = await ctx.runMutation(internal.operations.accompaniments.pauseAccompaniment, {
      tokenIdentifier,
      accompanimentId,
    });
    return await unwrapAuditedActionResult(ctx, result, {
      tokenIdentifier,
      action: "accompaniment:status_changed",
      resourceType: "accompaniment",
      resourceId: accompanimentId,
    });
  },
});

/**
 * Reactiva un acompañamiento en pausa (TI2-152), con las mismas reglas de
 * permiso y errores que la pausa, y tampoco recibe motivo. `conflict` si no
 * está en pausa: un acompañamiento cerrado no se reabre.
 */
export const reactivateAccompaniment = action({
  args: statusChangeArgs,
  returns: statusChangeResultValidator,
  handler: async (ctx, { accompanimentId }): Promise<Infer<typeof statusChangeResultValidator>> => {
    const tokenIdentifier = (await ctx.auth.getUserIdentity())?.tokenIdentifier ?? null;
    const result = await ctx.runMutation(
      internal.operations.accompaniments.reactivateAccompaniment,
      {
        tokenIdentifier,
        accompanimentId,
      },
    );
    return await unwrapAuditedActionResult(ctx, result, {
      tokenIdentifier,
      action: "accompaniment:status_changed",
      resourceType: "accompaniment",
      resourceId: accompanimentId,
    });
  },
});

/**
 * Cuántas atenciones cancelaría el cierre (TI2-152), para mostrarlo antes de
 * confirmar. `unrecordedAppointments` cuenta las atenciones vigentes cuya hora
 * ya pasó: mientras no sea cero, el cierre responde `conflict`. La cifra es
 * informativa y no se actualiza sola con el paso del tiempo; el cierre
 * devuelve la real.
 */
export const getAccompanimentClosurePreview = query({
  args: { accompanimentId: v.id("accompaniments") },
  returns: v.object({
    appointmentsToCancel: v.number(),
    unrecordedAppointments: v.number(),
  }),
  handler: async (ctx, { accompanimentId }) => {
    const identity = await ctx.auth.getUserIdentity();
    return unwrapApiResult(
      await previewAccompanimentClosure(
        {
          auth: privacyAwareAuthorizationReader(ctx),
          appointments: pendingAppointmentsReader(ctx),
        },
        { tokenIdentifier: identity?.tokenIdentifier ?? null, accompanimentId },
      ),
    );
  },
});

const closeAccompanimentResultValidator = v.object({
  accompanimentId: v.id("accompaniments"),
  status: accompanimentStatusUnion,
  cancelledAppointments: v.number(),
});

/**
 * Cierra un acompañamiento activo o en pausa (TI2-152).
 *
 * Cancela sus atenciones futuras como `cancelled_by_cereti`, libera cada cupo
 * y devuelve cuántas canceló. Después el acompañamiento es de solo lectura y
 * no se reabre. El motivo es opcional y queda en el acompañamiento junto a
 * quién cerró y cuándo, como `motivoCierre?` del MER. `conflict` si ya está
 * cerrado, si queda una atención vigente cuya hora ya pasó o si el motivo
 * supera el tope, y entonces no se guarda nada.
 */
export const closeAccompaniment = action({
  args: { ...statusChangeArgs, reason: v.optional(v.string()) },
  returns: closeAccompanimentResultValidator,
  handler: async (
    ctx,
    { accompanimentId, reason },
  ): Promise<Infer<typeof closeAccompanimentResultValidator>> => {
    const tokenIdentifier = (await ctx.auth.getUserIdentity())?.tokenIdentifier ?? null;
    const result = await ctx.runMutation(internal.operations.accompaniments.closeAccompaniment, {
      tokenIdentifier,
      accompanimentId,
      ...(reason === undefined ? {} : { reason }),
    });
    return await unwrapAuditedActionResult(ctx, result, {
      tokenIdentifier,
      action: "accompaniment:status_changed",
      resourceType: "accompaniment",
      resourceId: accompanimentId,
    });
  },
});

/**
 * Actualiza las necesidades de acceso del estudiante (TI2-156).
 *
 * Solo el estudiante dueño, sobre un acompañamiento activo o en pausa. El
 * cambio se aplica a atenciones futuras sin alterar lo registrado antes: las
 * anteriores conservan su fila. Las futuras que dejan de ser compatibles se
 * avisan a sus profesionales para coordinar una solución, sin cancelarlas.
 */
export const updateAccompanimentNeeds = action({
  args: {
    accompanimentId: v.id("accompaniments"),
    accessNeeds: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, { accompanimentId, accessNeeds }): Promise<null> => {
    const tokenIdentifier = (await ctx.auth.getUserIdentity())?.tokenIdentifier ?? null;
    const result = await ctx.runMutation(
      internal.operations.accompaniments.updateAccompanimentNeeds,
      { tokenIdentifier, accompanimentId, accessNeeds },
    );
    return await unwrapAuditedActionResult(ctx, result, {
      tokenIdentifier,
      action: "accompaniment:needs_updated",
      resourceType: "accompaniment",
      resourceId: accompanimentId,
    });
  },
});
