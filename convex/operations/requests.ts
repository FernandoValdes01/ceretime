import { v } from "convex/values";
import { recordOperationAudit } from "../application/audit/recorder";
import {
  acceptRequest as acceptRequestUseCase,
  cancelRequest as cancelRequestUseCase,
  closeRequestWithoutAccompaniment as closeRequestWithoutAccompanimentUseCase,
  registerRequest as registerRequestUseCase,
  requestAdditionalInformation as requestAdditionalInformationUseCase,
  takeRequest as takeRequestUseCase,
} from "../application/requests/commands";
import {
  recordReferralAcceptance as recordReferralAcceptanceUseCase,
  recordReferralContact as recordReferralContactUseCase,
  referRequest as referRequestUseCase,
  registerOfficialRequest as registerOfficialRequestUseCase,
} from "../application/requests/referrals";
import { respondToInformationRequest as respondToInformationRequestUseCase } from "../application/requests/respond";
import { releaseRequest as releaseRequestUseCase } from "../application/requests/takes";
import { env, internalMutation, internalQuery } from "../_generated/server";
import { SPRINT_1_REQUEST_STATES } from "../domain/requests/state";
import { accompanimentOpener } from "../infrastructure/accompaniments/repository";
import { auditActorReader, auditEventRecorder } from "../infrastructure/audit/repository";
import { notificationEventRecorder } from "../infrastructure/notifications/repository";
import {
  activeProfessionalReader,
  activeStudentByEmailReader,
  activeStudentReader,
  requestStore,
} from "../infrastructure/requests/repository";
import {
  accessNeedSelectionValidator,
  accompanimentStatusUnion,
  generalAvailabilityValidator,
  modalityUnion,
  requestStatusUnion,
} from "../infrastructure/validators";

/**
 * Módulo de funciones internas para la entidad 'requests'.
 * Operan con el esquema oficial de Convex y datos ficticios.
 * Solo persistencia: las transiciones de estado las aplica TI2-21, aquí no
 * se valida ningún cambio de estado.
 */

// La semilla crea solicitudes abiertas o aceptadas; un cierre se persiste por
// su caso de uso, no por esta vía.
const seedRequestStatusUnion = v.union(...SPRINT_1_REQUEST_STATES.map((state) => v.literal(state)));

/**
 * Crea una solicitud ficticia de prueba para validar persistencia y estados.
 *
 * Misma guardia que `createTestUser`: solo opera con `TEST_SEEDS_ENABLED ===
 * "true"`, así que en producción se rechaza.
 */
export const createTestRequest = internalMutation({
  args: {
    studentId: v.id("users"),
    status: seedRequestStatusUnion,
    accessNeeds: v.string(),
  },
  handler: async (ctx, args) => {
    if (env.TEST_SEEDS_ENABLED !== "true") {
      throw new Error("Las semillas de prueba no están habilitadas en este entorno");
    }
    return await ctx.db.insert("requests", { ...args, createdAt: Date.now() });
  },
});

/**
 * Consulta una solicitud ficticia por su ID interno.
 */
export const getRequestById = internalQuery({
  args: { id: v.id("requests") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

/**
 * Operaciones internas auditadas de solicitudes (TI2-176).
 *
 * Devuelven `ApiResult` para que las acciones públicas de
 * `presentation/requests` persistan todo rechazo (`denied`) en
 * `appointmentAuditEvents` antes de lanzar `unauthorized`. El éxito registra su
 * evento en la misma transacción que el cambio.
 */

/** Misma forma de envío que `createRequest`, sin RUT ni datos sensibles extra. */
const createRequestArgs = {
  accessNeeds: v.optional(v.union(v.string(), v.array(accessNeedSelectionValidator))),
  needSummary: v.optional(v.string()),
  expectedOutcome: v.optional(v.string()),
  otherAccessNeed: v.optional(v.string()),
  modalityPreference: v.optional(modalityUnion),
  generalAvailability: v.optional(generalAvailabilityValidator),
  preferredAccessibleInformationChannel: v.optional(v.string()),
};

const apiErrorValidator = v.object({ code: v.string(), message: v.string() });

const requestEntityValidator = v.object({
  _id: v.id("requests"),
  studentId: v.id("users"),
  status: requestStatusUnion,
  createdAt: v.number(),
  accessNeeds: v.string(),
});

const acceptedAccompanimentEntityValidator = v.object({
  _id: v.id("accompaniments"),
  studentId: v.id("users"),
  status: accompanimentStatusUnion,
  objective: v.string(),
  accessNeeds: v.string(),
  referenceCode: v.string(),
  requestId: v.optional(v.id("requests")),
  view: v.literal("full"),
});

const auditedRequestResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: requestEntityValidator }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

const auditedAcceptedAccompanimentResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: acceptedAccompanimentEntityValidator }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

/** Registra una solicitud del Estudiante y audita `request:created` en la misma transacción. */
export const createRequest = internalMutation({
  args: {
    ...createRequestArgs,
    tokenIdentifier: v.union(v.string(), v.null()),
  },
  returns: auditedRequestResultValidator,
  handler: async (ctx, args) => {
    const { tokenIdentifier, ...submission } = args;
    const result = await registerRequestUseCase(
      {
        students: activeStudentReader(ctx),
        requests: requestStore(ctx),
        notifications: notificationEventRecorder(ctx),
        now: Date.now,
      },
      { tokenIdentifier, submission },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier,
          action: "request:created",
          resourceType: "request",
          resourceId: result.data._id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Toma una solicitud recibida y audita `request:taken` en la misma transacción. */
export const takeRequest = internalMutation({
  args: { tokenIdentifier: v.union(v.string(), v.null()), requestId: v.id("requests") },
  returns: auditedRequestResultValidator,
  handler: async (ctx, args) => {
    const result = await takeRequestUseCase(
      {
        professionals: activeProfessionalReader(ctx),
        requests: requestStore(ctx),
        notifications: notificationEventRecorder(ctx),
        now: Date.now,
      },
      { tokenIdentifier: args.tokenIdentifier, requestId: args.requestId },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "request:taken",
          resourceType: "request",
          resourceId: result.data._id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Pide información adicional al Estudiante y audita `request:info_requested`. */
export const requestAdditionalInformation = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    requestId: v.id("requests"),
    reason: v.string(),
  },
  returns: auditedRequestResultValidator,
  handler: async (ctx, args) => {
    const result = await requestAdditionalInformationUseCase(
      {
        professionals: activeProfessionalReader(ctx),
        requests: requestStore(ctx),
        notifications: notificationEventRecorder(ctx),
        now: Date.now,
      },
      { tokenIdentifier: args.tokenIdentifier, requestId: args.requestId, reason: args.reason },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "request:info_requested",
          resourceType: "request",
          resourceId: result.data._id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Acepta la solicitud, abre el acompañamiento y audita `request:accepted`. */
export const acceptRequest = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    requestId: v.id("requests"),
    objective: v.string(),
  },
  returns: auditedAcceptedAccompanimentResultValidator,
  handler: async (ctx, args) => {
    const result = await acceptRequestUseCase(
      {
        professionals: activeProfessionalReader(ctx),
        requests: requestStore(ctx),
        accompaniments: accompanimentOpener(ctx),
        notifications: notificationEventRecorder(ctx),
        now: Date.now,
      },
      {
        tokenIdentifier: args.tokenIdentifier,
        requestId: args.requestId,
        objective: args.objective,
      },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "request:accepted",
          resourceType: "request",
          resourceId: args.requestId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Cancela la solicitud propia del Estudiante y audita `request:cancelled`. */
export const cancelRequest = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    requestId: v.id("requests"),
    reason: v.string(),
  },
  returns: auditedRequestResultValidator,
  handler: async (ctx, args) => {
    const result = await cancelRequestUseCase(
      {
        students: activeStudentReader(ctx),
        requests: requestStore(ctx),
        notifications: notificationEventRecorder(ctx),
        now: Date.now,
      },
      { tokenIdentifier: args.tokenIdentifier, requestId: args.requestId, reason: args.reason },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "request:cancelled",
          resourceType: "request",
          resourceId: result.data._id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Responde a la información pedida y audita `request:info_responded`. */
export const respondToInformationRequest = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    requestId: v.id("requests"),
    response: v.string(),
  },
  returns: auditedRequestResultValidator,
  handler: async (ctx, args) => {
    const result = await respondToInformationRequestUseCase(
      {
        students: activeStudentReader(ctx),
        requests: requestStore(ctx),
        notifications: notificationEventRecorder(ctx),
        now: Date.now,
      },
      { tokenIdentifier: args.tokenIdentifier, requestId: args.requestId, response: args.response },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "request:info_responded",
          resourceType: "request",
          resourceId: result.data._id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Libera una solicitud tomada y audita `request:released` en la misma transacción. */
export const releaseRequest = internalMutation({
  args: { tokenIdentifier: v.union(v.string(), v.null()), requestId: v.id("requests") },
  handler: async (ctx, args) => {
    const result = await releaseRequestUseCase(
      {
        professionals: activeProfessionalReader(ctx),
        requests: requestStore(ctx),
        now: Date.now,
      },
      { tokenIdentifier: args.tokenIdentifier, requestId: args.requestId },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "request:released",
          resourceType: "request",
          resourceId: result.data._id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Cierra la solicitud sin acompañamiento y audita `request:closed`. */
export const closeRequestWithoutAccompaniment = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    requestId: v.id("requests"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const result = await closeRequestWithoutAccompanimentUseCase(
      {
        professionals: activeProfessionalReader(ctx),
        requests: requestStore(ctx),
        notifications: notificationEventRecorder(ctx),
        now: Date.now,
      },
      { tokenIdentifier: args.tokenIdentifier, requestId: args.requestId, reason: args.reason },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "request:closed",
          resourceType: "request",
          resourceId: result.data._id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Registra una solicitud por canal oficial y audita `request:created`. */
export const registerOfficialRequest = internalMutation({
  args: {
    ...createRequestArgs,
    tokenIdentifier: v.union(v.string(), v.null()),
    studentEmail: v.string(),
    receivedAt: v.optional(v.number()),
    originUnit: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { tokenIdentifier, studentEmail, receivedAt, originUnit, ...submission } = args;
    const result = await registerOfficialRequestUseCase(
      {
        professionals: activeProfessionalReader(ctx),
        students: activeStudentByEmailReader(ctx),
        requests: requestStore(ctx),
        notifications: notificationEventRecorder(ctx),
        now: Date.now,
      },
      {
        tokenIdentifier,
        studentEmail,
        submission,
        ...(receivedAt === undefined ? {} : { receivedAt }),
        ...(originUnit === undefined ? {} : { originUnit }),
      },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier,
          action: "request:created",
          resourceType: "request",
          resourceId: result.data._id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Registra el contacto de una derivación de entrada y audita `request:referral_updated`. */
export const recordReferralContact = internalMutation({
  args: { tokenIdentifier: v.union(v.string(), v.null()), requestId: v.id("requests") },
  handler: async (ctx, args) => {
    const result = await recordReferralContactUseCase(
      {
        professionals: activeProfessionalReader(ctx),
        requests: requestStore(ctx),
        now: Date.now,
      },
      { tokenIdentifier: args.tokenIdentifier, requestId: args.requestId },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "request:referral_updated",
          resourceType: "request",
          resourceId: result.data._id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Registra la aceptación de una derivación de entrada y audita `request:referral_updated`. */
export const recordReferralAcceptance = internalMutation({
  args: { tokenIdentifier: v.union(v.string(), v.null()), requestId: v.id("requests") },
  handler: async (ctx, args) => {
    const result = await recordReferralAcceptanceUseCase(
      {
        professionals: activeProfessionalReader(ctx),
        requests: requestStore(ctx),
        now: Date.now,
      },
      { tokenIdentifier: args.tokenIdentifier, requestId: args.requestId },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "request:referral_updated",
          resourceType: "request",
          resourceId: result.data._id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Deriva la solicitud a otra unidad y audita `request:referred`. */
export const referRequest = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    requestId: v.id("requests"),
    destinationUnit: v.string(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const result = await referRequestUseCase(
      {
        professionals: activeProfessionalReader(ctx),
        requests: requestStore(ctx),
        notifications: notificationEventRecorder(ctx),
        now: Date.now,
      },
      {
        tokenIdentifier: args.tokenIdentifier,
        requestId: args.requestId,
        destinationUnit: args.destinationUnit,
        reason: args.reason,
      },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "request:referred",
          resourceType: "request",
          resourceId: result.data._id,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});
