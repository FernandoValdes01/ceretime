import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation, internalQuery } from "../_generated/server";
import { recordOperationAudit } from "../application/audit/recorder";
import {
  expireOverdueJustifications as expireOverdueJustificationsUseCase,
  reviewAppointmentJustification as reviewAppointmentJustificationUseCase,
  submitAppointmentJustification as submitAppointmentJustificationUseCase,
} from "../application/appointments/changes";
import {
  getOnlineAccess as getOnlineAccessUseCase,
  setOnlineAccessLink as setOnlineAccessLinkUseCase,
} from "../application/appointments/online_access";
import { sendDueAppointmentReminders as sendDueAppointmentRemindersUseCase } from "../application/appointments/reminders";
import { APPOINTMENT_CONTRACT_VERSION } from "../domain/appointments/appointment";
import {
  appointmentChangeReader,
  appointmentTransitionRepository,
  onlineAccessReader,
  onlineAccessStore,
  pendingJustificationsReader,
  upcomingAppointmentsReader,
} from "../infrastructure/appointments/repository";
import { auditActorReader, auditEventRecorder } from "../infrastructure/audit/repository";
import {
  internalNotificationEventRecorder,
  notificationEventRecorder,
} from "../infrastructure/notifications/repository";
import { justificationDecisionUnion } from "../infrastructure/validators";
import { privacyAwareAuthorizationReader } from "../infrastructure/privacy/authorization_reader";

/**
 * Despacho del cierre automático de justificaciones vencidas (TI2-147).
 *
 * Función interna: no forma parte de la API que consumen Web o Mobile. La
 * ejecuta `crons.ts` periódicamente y continúa por lotes con el cursor del
 * índice mientras queden filas por revisar; termina cuando `isDone` es
 * verdadero. La decisión vive en Aplicación (`changes.ts`): acá solo se arman
 * los adaptadores de Convex.
 */

/** Tope de inasistencias por ejecución, acotado por los límites de la mutation. */
const JUSTIFICATION_SWEEP_LIMIT = 50;

export const expireOverdueJustifications = internalMutation({
  args: {
    cursor: v.union(v.string(), v.null()),
    limit: v.optional(v.number()),
  },
  returns: v.object({
    expired: v.number(),
    cursor: v.union(v.string(), v.null()),
    isDone: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const limit = args.limit ?? JUSTIFICATION_SWEEP_LIMIT;
    const result = await expireOverdueJustificationsUseCase(
      {
        appointments: pendingJustificationsReader(ctx),
        persister: appointmentTransitionRepository(ctx).persister,
        notifications: notificationEventRecorder(ctx),
      },
      { cursor: args.cursor, limit },
    );
    if (!result.isDone) {
      await ctx.scheduler.runAfter(
        0,
        internal.operations.appointments.expireOverdueJustifications,
        { cursor: result.cursor, limit },
      );
    }
    return { expired: result.expired, cursor: result.cursor, isDone: result.isDone };
  },
});

/** Tope de atenciones por lote del recordatorio, acotado por los límites de la mutation. */
const REMINDER_SWEEP_LIMIT = 50;

/**
 * Despacho del recordatorio de atenciones vigentes. Función interna: la
 * ejecuta `crons.ts` desde el primer estado y continúa por lotes hasta
 * recorrerlos todos. La decisión vive en Aplicación (`reminders.ts`).
 */
export const sendDueAppointmentReminders = internalMutation({
  args: {
    statusIndex: v.number(),
    cursor: v.union(v.string(), v.null()),
  },
  returns: v.object({ reminded: v.number(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const result = await sendDueAppointmentRemindersUseCase(
      {
        appointments: upcomingAppointmentsReader(ctx),
        notifications: notificationEventRecorder(ctx),
        internalNotifications: internalNotificationEventRecorder(ctx),
      },
      { statusIndex: args.statusIndex, cursor: args.cursor, limit: REMINDER_SWEEP_LIMIT },
    );
    if (result.next !== null) {
      await ctx.scheduler.runAfter(
        0,
        internal.operations.appointments.sendDueAppointmentReminders,
        result.next,
      );
    }
    return { reminded: result.reminded, isDone: result.next === null };
  },
});

const onlineAccessViewValidator = v.union(
  v.object({ status: v.literal("pending"), version: v.literal(APPOINTMENT_CONTRACT_VERSION) }),
  v.object({
    status: v.literal("available"),
    link: v.string(),
    version: v.literal(APPOINTMENT_CONTRACT_VERSION),
  }),
  v.object({
    status: v.literal("not_applicable"),
    version: v.literal(APPOINTMENT_CONTRACT_VERSION),
  }),
);

/**
 * Lectura interna del acceso en línea para auditar accesos permitidos y
 * rechazados desde `presentation/appointments.getOnlineAccess` (TI2-176).
 */
export const readOnlineAccess = internalQuery({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    appointmentId: v.string(),
  },
  returns: v.union(
    v.object({
      status: v.literal("ok"),
      data: onlineAccessViewValidator,
      normalizedAppointmentId: v.union(v.id("appointments"), v.null()),
    }),
    v.object({
      status: v.literal("error"),
      error: v.object({ code: v.string(), message: v.string() }),
    }),
  ),
  handler: async (ctx, args) => {
    const result = await getOnlineAccessUseCase(
      { auth: privacyAwareAuthorizationReader(ctx), appointments: onlineAccessReader(ctx) },
      { tokenIdentifier: args.tokenIdentifier, appointmentId: args.appointmentId },
    );
    if (result.status === "error") {
      return { status: "error" as const, error: result.error };
    }
    return {
      status: "ok" as const,
      data: { ...result.data, version: APPOINTMENT_CONTRACT_VERSION },
      normalizedAppointmentId: ctx.db.normalizeId("appointments", args.appointmentId),
    };
  },
});

/**
 * Operaciones internas auditadas de atenciones (TI2-176).
 *
 * Devuelven `ApiResult` para que las acciones públicas de
 * `presentation/appointments` persistan todo rechazo (`denied`) en
 * `appointmentAuditEvents` antes de lanzar `unauthorized`. El éxito registra su
 * evento en la misma transacción que el cambio.
 */

const appointmentChangeResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: v.object({ appointmentId: v.string() }) }),
  v.object({
    status: v.literal("error"),
    error: v.object({ code: v.string(), message: v.string() }),
  }),
);

const appointmentVersion = v.literal(APPOINTMENT_CONTRACT_VERSION);

/** Entrega la justificación de una inasistencia y audita el envío. */
export const submitAppointmentJustification = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    appointmentId: v.string(),
    explanation: v.string(),
    supportingDocumentReceived: v.boolean(),
    version: appointmentVersion,
  },
  returns: appointmentChangeResultValidator,
  handler: async (ctx, args) => {
    const result = await submitAppointmentJustificationUseCase(
      {
        auth: privacyAwareAuthorizationReader(ctx),
        appointments: appointmentChangeReader(ctx),
        persister: appointmentTransitionRepository(ctx).persister,
        notifications: notificationEventRecorder(ctx),
      },
      {
        tokenIdentifier: args.tokenIdentifier,
        appointmentId: args.appointmentId,
        explanation: args.explanation,
        supportingDocumentReceived: args.supportingDocumentReceived,
      },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "appointment:justification_submitted",
          resourceType: "appointment",
          resourceId: result.data.appointmentId,
          appointmentId: result.data.appointmentId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Revisa la justificación pendiente y audita la decisión. */
export const reviewAppointmentJustification = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    appointmentId: v.string(),
    review: justificationDecisionUnion,
    explanation: v.optional(v.string()),
    version: appointmentVersion,
  },
  returns: appointmentChangeResultValidator,
  handler: async (ctx, args) => {
    const result = await reviewAppointmentJustificationUseCase(
      {
        auth: privacyAwareAuthorizationReader(ctx),
        appointments: appointmentChangeReader(ctx),
        persister: appointmentTransitionRepository(ctx).persister,
        notifications: notificationEventRecorder(ctx),
      },
      {
        tokenIdentifier: args.tokenIdentifier,
        appointmentId: args.appointmentId,
        review: args.review,
        ...(args.explanation === undefined ? {} : { explanation: args.explanation }),
      },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "appointment:justification_reviewed",
          resourceType: "appointment",
          resourceId: result.data.appointmentId,
          appointmentId: result.data.appointmentId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Agrega o reemplaza el enlace de la atención y audita el cambio. */
export const setOnlineAccessLink = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    appointmentId: v.string(),
    link: v.string(),
    version: appointmentVersion,
  },
  returns: appointmentChangeResultValidator,
  handler: async (ctx, args) => {
    const result = await setOnlineAccessLinkUseCase(
      {
        auth: privacyAwareAuthorizationReader(ctx),
        appointments: onlineAccessStore(ctx),
        notifications: notificationEventRecorder(ctx),
      },
      {
        tokenIdentifier: args.tokenIdentifier,
        appointmentId: args.appointmentId,
        link: args.link,
      },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "appointment:online_access_updated",
          resourceType: "appointment",
          resourceId: result.data.appointmentId,
          appointmentId: result.data.appointmentId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});
