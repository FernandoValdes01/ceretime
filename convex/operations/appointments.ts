import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation, internalQuery } from "../_generated/server";
import { expireOverdueJustifications as expireOverdueJustificationsUseCase } from "../application/appointments/changes";
import { getOnlineAccess as getOnlineAccessUseCase } from "../application/appointments/online_access";
import { APPOINTMENT_CONTRACT_VERSION } from "../domain/appointments/appointment";
import {
  appointmentTransitionRepository,
  onlineAccessReader,
  pendingJustificationsReader,
} from "../infrastructure/appointments/repository";
import { notificationEventRecorder } from "../infrastructure/notifications/repository";
import { privacyAwareAuthorizationReader } from "../presentation/privacyAuthorization";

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
