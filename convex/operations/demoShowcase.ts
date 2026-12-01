import type { UserIdentity } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { assignAccompaniment } from "../application/accompaniments/commands";
import { recordOperationAudit } from "../application/audit/recorder";
import { closeAccompaniment, pauseAccompaniment } from "../application/accompaniments/status";
import { bookAppointment } from "../application/appointments/booking";
import {
  cancelAppointment,
  recordAppointmentAttendance,
  submitAppointmentJustification,
} from "../application/appointments/changes";
import { saveFollowUpRecord } from "../application/follow_up/commands";
import {
  resolvePrivacyRequest,
  startPrivacyRequestReview,
  submitPrivacyRequest,
} from "../application/privacy/commands";
import {
  acceptRequest,
  closeRequestWithoutAccompaniment,
  registerRequest,
  requestAdditionalInformation,
  takeRequest,
} from "../application/requests/commands";
import type { AuditAction, AuditResourceType } from "../domain/audit/audit";
import { AGENDA_TIME_ZONE, civilRangeToInstantRange } from "../domain/availability/availability";
import type { PrivacyRequestKind } from "../domain/privacy/privacy_request";
import {
  accompanimentAssignmentStore,
  accompanimentNeedsReader,
  accompanimentOpener,
  accompanimentStatusWriter,
} from "../infrastructure/accompaniments/repository";
import { findUserByEmail } from "../infrastructure/accounts/repository";
import {
  appointmentAgendaReader,
  appointmentChangeReader,
  appointmentOccupier,
  appointmentTransitionRepository,
  pendingAppointmentsReader,
  syncAppointmentProfessional,
} from "../infrastructure/appointments/repository";
import {
  appointmentAuditRecorder,
  auditActorReader,
  auditEventRecorder,
} from "../infrastructure/audit/repository";
import { availabilityReader } from "../infrastructure/availability/repository";
import { followUpRecorder } from "../infrastructure/follow_up/repository";
import { internalNotificationEventRecorder } from "../infrastructure/notifications/repository";
import { privacyProfileReader, privacyRequestStore } from "../infrastructure/privacy/repository";
import {
  activeProfessionalReader,
  activeStudentReader,
  requestStore,
} from "../infrastructure/requests/repository";
import { compatibilitySpaceSource } from "../infrastructure/spaces/repository";
import { privacyAwareAuthorizationReader } from "../presentation/privacyAuthorization";

/**
 * Muestra de la demo: estados distintos en cada vista de los cuatro roles.
 *
 * La carga base (`demoAccess.seed`) deja lo mínimo para el recorrido. Esta
 * parte suma, una sola vez por deployment, solicitudes, acompañamientos,
 * atenciones, seguimientos, privacidad y una historia para los reportes, sin
 * llenar ninguna lista. Todo pasa por los casos de uso reales con las
 * identidades de prueba, salvo lo que ocurrió en el pasado: las atenciones
 * pasadas se insertan con la forma de la reserva y luego reciben su registro
 * por el caso de uso, y la historia de los reportes se inserta directo, como
 * `fictitiousData.loadReportSamples`. Cada cambio deja su registro en la
 * bitácora, como la operación real. Los avisos usan el registro interno, así
 * ninguna carga envía correos a las direcciones ficticias `demo.*`.
 *
 * Las fechas se calculan desde el día de la carga, en días hábiles de la zona
 * de la agenda: las atenciones futuras caen dentro de las dos semanas
 * siguientes, así que conviene cargar en la semana de la demostración.
 */

export type ShowcaseAccounts = {
  readonly tokens: {
    readonly student: string;
    readonly professional: string;
    readonly admin: string;
  };
  readonly professionalId: Id<"users">;
  readonly internId: Id<"users">;
  /** «Sala de Prueba»: sus condiciones cubren cada necesidad de esta muestra. */
  readonly spaceId: Id<"spaces">;
  /** Etiquetas del catálogo que la sala cubre. */
  readonly needs: {
    readonly writtenCommunication: string;
    readonly extendedTime: string;
    readonly accessibleRoom: string;
    readonly reducedStimulation: string;
  };
};

// Mismo emisor inventado de los estudiantes de apoyo de la carga base: ningún
// inicio de sesión coincide con estas cuentas.
const SUPPORT_ISSUER = "demo-ficticio";

const SHOWCASE_PEOPLE = {
  review: {
    email: "demo.apoyo3@alu.uct.cl",
    fullName: "Estudiante de Apoyo Tres",
    role: "student",
  },
  closedRequest: {
    email: "demo.apoyo4@alu.uct.cl",
    fullName: "Estudiante de Apoyo Cuatro",
    role: "student",
  },
  paused: {
    email: "demo.apoyo5@alu.uct.cl",
    fullName: "Estudiante de Apoyo Cinco",
    role: "student",
  },
  closedAccompaniment: {
    email: "demo.apoyo6@alu.uct.cl",
    fullName: "Estudiante de Apoyo Seis",
    role: "student",
  },
  history: {
    email: "demo.historial@alu.uct.cl",
    fullName: "Estudiante de Historial",
    role: "student",
  },
  historyProfessional: {
    email: "demo.profesional2@uct.cl",
    fullName: "Profesional de Apoyo",
    role: "professional",
  },
  pendingIntern: {
    email: "demo.practicante2@alu.uct.cl",
    fullName: "Practicante por Habilitar",
    role: "intern",
  },
} as const satisfies Record<
  string,
  { email: string; fullName: string; role: Doc<"users">["role"] }
>;

type ShowcaseKey = keyof typeof SHOWCASE_PEOPLE;

const supportToken = (key: ShowcaseKey) => `${SUPPORT_ISSUER}|${key}`;
const ACCEPTED_SUPPORT_EMAIL = "demo.apoyo2@alu.uct.cl";
const RECEIVED_SUPPORT_TOKEN = `${SUPPORT_ISSUER}|received`;

/** Los casos de uso devuelven sus rechazos: aquí son una muestra rota. */
function succeeded<T>(
  result: { status: "ok"; data: T } | { status: "error"; error: { message: string } },
): T {
  if (result.status === "error") throw new Error(result.error.message);
  return result.data;
}

function identityOf(tokenIdentifier: string): UserIdentity {
  const separator = tokenIdentifier.indexOf("|");
  return {
    issuer: tokenIdentifier.slice(0, separator),
    subject: tokenIdentifier.slice(separator + 1),
    tokenIdentifier,
  };
}

// --- Calendario civil de la agenda -----------------------------------------

const DAY_MS = 86_400_000;
const civilDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: AGENDA_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function civilToday(now: number): string {
  const parts = civilDateFormatter.formatToParts(now);
  const part = (type: string) => parts.find((candidate) => candidate.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function shiftCivilDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function isBusinessDay(day: string): boolean {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday !== 0 && weekday !== 6;
}

/** Día hábil número `count` antes (negativo) o después (positivo) de `day`. */
function businessDay(day: string, count: number): string {
  const step = count < 0 ? -1 : 1;
  let cursor = day;
  for (let found = 0; found < Math.abs(count);) {
    cursor = shiftCivilDay(cursor, step);
    if (isBusinessDay(cursor)) found += 1;
  }
  return cursor;
}

/** Instante de una fecha y minuto civiles en la zona de la agenda. */
function agendaInstant(day: string, minuteOfDay: number): number {
  const { startAt } = civilRangeToInstantRange({ from: day, to: day, timeZone: AGENDA_TIME_ZONE });
  return startAt + minuteOfDay * 60_000;
}

// Cupos presenciales de la Profesional de prueba: 14:00, 15:00 y 16:00.
const AT_14 = 14 * 60;
const AT_15 = 15 * 60;
const AT_16 = 16 * 60;
const SLOT_MS = 60 * 60_000;

// --- Composición de los casos de uso ---------------------------------------

function showcaseDeps(ctx: MutationCtx) {
  const notifications = internalNotificationEventRecorder(ctx);
  // Las atenciones de la muestra no se sincronizan con Calendar: las cuentas de
  // prueba no tienen Google vinculado y quedarían marcadas como pendientes.
  const calendarSync = { scheduleSync: async () => {} };
  const auth = privacyAwareAuthorizationReader(ctx);
  const persister = appointmentTransitionRepository(ctx).persister;
  const audit = appointmentAuditRecorder(ctx);
  return {
    requests: {
      students: activeStudentReader(ctx),
      professionals: activeProfessionalReader(ctx),
      requests: requestStore(ctx),
      accompaniments: accompanimentOpener(ctx),
      notifications,
      now: Date.now,
    },
    booking: {
      auth,
      availability: availabilityReader(ctx),
      needs: accompanimentNeedsReader(ctx),
      compatibility: compatibilitySpaceSource(ctx),
      occupier: appointmentOccupier(ctx),
      audit,
      notifications,
      calendarSync,
    },
    changes: {
      auth,
      appointments: appointmentChangeReader(ctx),
      persister,
      audit,
      notifications,
      calendarSync,
    },
    status: {
      auth,
      accompaniments: accompanimentStatusWriter(ctx),
      appointments: pendingAppointmentsReader(ctx),
      persister,
      audit,
      notifications,
      calendarSync,
    },
    followUp: {
      auth,
      appointments: appointmentAgendaReader(ctx),
      recorder: followUpRecorder(ctx),
    },
    privacy: {
      profiles: privacyProfileReader(ctx),
      requests: privacyRequestStore(ctx),
      now: Date.now,
      notifications,
    },
  };
}

/**
 * Carga la muestra una sola vez por deployment: si ya existe el estudiante de
 * apoyo de la solicitud en revisión, no escribe nada.
 */
export async function seedShowcase(ctx: MutationCtx, accounts: ShowcaseAccounts): Promise<boolean> {
  if ((await findUserByEmail(ctx, SHOWCASE_PEOPLE.review.email)) !== null) return false;

  const insertPerson = async (key: ShowcaseKey) =>
    await ctx.db.insert("users", {
      ...SHOWCASE_PEOPLE[key],
      // El Practicante queda por habilitar, para mostrar la habilitación en vivo.
      institutionalStatus: key === "pendingIntern" ? "pending" : "enabled",
      accountStatus: "active",
      tokenIdentifier: supportToken(key),
    });
  for (const key of ["review", "closedRequest", "paused", "closedAccompaniment"] as const) {
    await insertPerson(key);
  }
  const historyStudentId = await insertPerson("history");
  const historyProfessionalId = await insertPerson("historyProfessional");
  await insertPerson("pendingIntern");

  const deps = showcaseDeps(ctx);
  const { tokens, needs } = accounts;
  const today = civilToday(Date.now());

  /** Cada cambio deja en la bitácora el mismo registro que su operación real. */
  const audited = async (
    tokenIdentifier: string,
    action: AuditAction,
    resourceType: AuditResourceType,
    resourceId: string,
  ) =>
    await recordOperationAudit(
      { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
      {
        tokenIdentifier,
        action,
        resourceType,
        resourceId,
        ...(resourceType === "appointment" ? { appointmentId: resourceId } : {}),
        result: "succeeded",
      },
    );
  const asProfessional = (action: AuditAction, resourceType: AuditResourceType, id: string) =>
    audited(tokens.professional, action, resourceType, id);

  const register = async (tokenIdentifier: string, accessNeeds: string) => {
    const request = succeeded(
      await registerRequest(deps.requests, { tokenIdentifier, submission: { accessNeeds } }),
    );
    await audited(tokenIdentifier, "request:created", "request", request._id);
    return request;
  };
  const take = async (requestId: Id<"requests">) => {
    succeeded(
      await takeRequest(deps.requests, { tokenIdentifier: tokens.professional, requestId }),
    );
    await asProfessional("request:taken", "request", requestId);
  };
  const accept = async (requestId: Id<"requests">, objective: string) => {
    const accompaniment = succeeded(
      await acceptRequest(deps.requests, {
        tokenIdentifier: tokens.professional,
        requestId,
        objective,
      }),
    );
    await asProfessional("request:accepted", "request", requestId);
    return accompaniment;
  };
  const assignIntern = async (accompanimentId: Id<"accompaniments">) => {
    const assignmentId = succeeded(
      await assignAccompaniment(
        accompanimentAssignmentStore(ctx),
        identityOf(tokens.professional),
        { accompanimentId, userId: accounts.internId, assignedRole: "intern" },
      ),
    );
    await asProfessional("assignment:granted", "assignment", assignmentId);
  };

  // --- Solicitudes en cada estado de la bandeja ---------------------------

  const underReview = await register(supportToken("review"), needs.reducedStimulation);
  await take(underReview._id);

  const closedRequest = await register(supportToken("closedRequest"), needs.accessibleRoom);
  await take(closedRequest._id);
  succeeded(
    await closeRequestWithoutAccompaniment(deps.requests, {
      tokenIdentifier: tokens.professional,
      requestId: closedRequest._id,
      reason: "La necesidad corresponde a otra unidad de la Universidad; se orientó al estudiante.",
    }),
  );
  await asProfessional("request:closed", "request", closedRequest._id);

  // El Estudiante de prueba tiene una solicitud esperando su respuesta, que
  // puede contestar en vivo, y un acompañamiento activo con historia.
  const awaiting = await register(tokens.student, needs.reducedStimulation);
  await take(awaiting._id);
  succeeded(
    await requestAdditionalInformation(deps.requests, {
      tokenIdentifier: tokens.professional,
      requestId: awaiting._id,
      reason: "Cuéntanos en qué asignaturas necesitas el apoyo para coordinarlo con tus docentes.",
    }),
  );
  await asProfessional("request:info_requested", "request", awaiting._id);

  const studentRequest = await register(tokens.student, needs.writtenCommunication);
  await take(studentRequest._id);
  const studentAccompaniment = await accept(
    studentRequest._id,
    "Acordar con los docentes la comunicación escrita en clases y evaluaciones.",
  );

  // --- Acompañamientos en pausa y cerrado ---------------------------------

  const pausedRequest = await register(supportToken("paused"), needs.extendedTime);
  await take(pausedRequest._id);
  const paused = await accept(
    pausedRequest._id,
    "Retomar el apoyo en evaluaciones cuando vuelva de su intercambio.",
  );
  await assignIntern(paused._id);
  succeeded(
    await pauseAccompaniment(deps.status, {
      tokenIdentifier: tokens.professional,
      accompanimentId: paused._id,
    }),
  );
  await asProfessional("accompaniment:status_changed", "accompaniment", paused._id);

  const closingRequest = await register(supportToken("closedAccompaniment"), needs.accessibleRoom);
  await take(closingRequest._id);
  const closing = await accept(
    closingRequest._id,
    "Coordinar salas accesibles para las clases prácticas del semestre.",
  );
  succeeded(
    await closeAccompaniment(deps.status, {
      tokenIdentifier: tokens.professional,
      accompanimentId: closing._id,
      reason: "Se cumplieron los objetivos del semestre.",
    }),
  );
  await asProfessional("accompaniment:status_changed", "accompaniment", closing._id);

  // --- Agenda: atenciones pasadas y futuras -------------------------------

  // Las atenciones pasadas ocurrieron antes de la carga: la versión de
  // necesidades se antedata para que la agenda las evalúe con ella.
  const firstPast = businessDay(today, -10);
  await backdateNeeds(
    ctx,
    studentAccompaniment._id,
    agendaInstant(shiftCivilDay(firstPast, -7), 0),
  );

  const acceptedSupport = await findUserByEmail(ctx, ACCEPTED_SUPPORT_EMAIL);
  const supportAccompaniment =
    acceptedSupport === null
      ? null
      : await ctx.db
          .query("accompaniments")
          .withIndex("by_student", (q) => q.eq("studentId", acceptedSupport._id))
          .first();
  if (acceptedSupport === null || supportAccompaniment === null) {
    throw new Error("Falta el acompañamiento de apoyo de la carga base");
  }
  await backdateNeeds(
    ctx,
    supportAccompaniment._id,
    agendaInstant(shiftCivilDay(firstPast, -7), 0),
  );

  const insertPast = async (
    accompaniment: { _id: Id<"accompaniments">; studentId: Id<"users"> },
    day: string,
    minuteOfDay: number,
  ) => {
    const startsAt = agendaInstant(day, minuteOfDay);
    const appointmentId = await ctx.db.insert("appointments", {
      accompanimentId: accompaniment._id,
      studentId: accompaniment.studentId,
      professionalId: accounts.professionalId,
      spaceId: accounts.spaceId,
      modality: "inPerson",
      status: "scheduled",
      startsAt,
      endsAt: startsAt + SLOT_MS,
      createdAt: startsAt - 7 * DAY_MS,
    });
    await syncAppointmentProfessional(ctx, {
      appointmentId,
      professionalId: accounts.professionalId,
    });
    return appointmentId;
  };
  const recordAttendance = async (
    appointmentId: Id<"appointments">,
    outcome: "completed" | "no_show",
  ) =>
    succeeded(
      await recordAppointmentAttendance(deps.changes, {
        tokenIdentifier: tokens.professional,
        appointmentId,
        outcome,
      }),
    );
  /** Reserva el primer cupo libre desde el día indicado, saltando feriados u ocupados. */
  const book = async (
    tokenIdentifier: string,
    accompanimentId: Id<"accompaniments">,
    fromBusinessDay: number,
    minuteOfDay: number,
  ) => {
    for (let offset = fromBusinessDay; offset < fromBusinessDay + 5; offset += 1) {
      const startAt = agendaInstant(businessDay(today, offset), minuteOfDay);
      const booked = await bookAppointment(deps.booking, {
        tokenIdentifier,
        accompanimentId,
        professionalId: accounts.professionalId,
        modality: "inPerson",
        spaceId: accounts.spaceId,
        startAt,
        endAt: startAt + SLOT_MS,
        timeZone: AGENDA_TIME_ZONE,
      });
      if (booked.status !== "ok") continue;
      const appointmentId = ctx.db.normalizeId("appointments", booked.data.appointmentId);
      const appointment = appointmentId === null ? null : await ctx.db.get(appointmentId);
      if (appointment !== null) return appointment;
    }
    throw new Error("No quedó un cupo libre para la muestra de la agenda");
  };

  // Estudiante de prueba: realizada con seguimiento, inasistencia con
  // justificación por revisar, una cancelada por CERETI y una agendada.
  const completed = await insertPast(studentAccompaniment, firstPast, AT_15);
  await recordAttendance(completed, "completed");
  const nextAppointment = await book(tokens.student, studentAccompaniment._id, 3, AT_15);
  succeeded(
    await saveFollowUpRecord(deps.followUp, {
      tokenIdentifier: tokens.professional,
      appointmentId: completed,
      agreements: [
        { description: "Los docentes entregan las instrucciones de cada evaluación por escrito." },
        { description: "El estudiante avisa con una semana de anticipación cada prueba." },
      ],
      tasks: [
        {
          description: "Enviar el calendario de evaluaciones del semestre.",
          responsible: "student",
          status: "done",
        },
        {
          description: "Escribir a los docentes de las tres asignaturas.",
          responsible: "professional",
          status: "in_progress",
        },
        {
          description: "Confirmar la sala para las evaluaciones con tiempo adicional.",
          responsible: "cereti",
          status: "pending",
        },
      ],
      nextSteps: "Revisar en la próxima atención la respuesta de los docentes.",
      suggestedNextAppointmentDate: civilToday(nextAppointment.startsAt),
      internalNote: "Prefiere que los acuerdos le lleguen por correo.",
    }),
  );
  await asProfessional("follow_up:saved", "follow_up", completed);

  const missed = await insertPast(studentAccompaniment, businessDay(today, -1), AT_14);
  await recordAttendance(missed, "no_show");
  succeeded(
    await submitAppointmentJustification(deps.changes, {
      tokenIdentifier: tokens.student,
      appointmentId: missed,
      explanation: "Se extendió una evaluación de laboratorio y no alcancé a llegar.",
      supportingDocumentReceived: true,
    }),
  );
  await audited(tokens.student, "appointment:justification_submitted", "appointment", missed);

  const cancelled = await book(tokens.student, studentAccompaniment._id, 2, AT_14);
  succeeded(
    await cancelAppointment(deps.changes, {
      tokenIdentifier: tokens.professional,
      appointmentId: cancelled._id,
      reason: "La Profesional tiene una reunión institucional en ese horario.",
    }),
  );

  // Acompañamiento de apoyo asignado al Practicante: una realizada sin
  // seguimiento todavía y una agendada que coordinó la Profesional.
  const supportCompleted = await insertPast(supportAccompaniment, businessDay(today, -5), AT_16);
  await recordAttendance(supportCompleted, "completed");
  await book(tokens.professional, supportAccompaniment._id, 1, AT_16);

  // --- Privacidad: recibida, en revisión y resuelta -----------------------

  const submitPrivacy = async (tokenIdentifier: string, kind: PrivacyRequestKind) => {
    const request = succeeded(await submitPrivacyRequest(deps.privacy, { tokenIdentifier, kind }));
    await audited(tokenIdentifier, "privacy_request:submitted", "privacy_request", request.id);
    return request;
  };
  const review = async (requestId: string) => {
    succeeded(
      await startPrivacyRequestReview(deps.privacy, { tokenIdentifier: tokens.admin, requestId }),
    );
    await audited(tokens.admin, "privacy_request:review_started", "privacy_request", requestId);
  };

  const access = await submitPrivacy(tokens.student, "access");
  await review(access.id);
  succeeded(
    await resolvePrivacyRequest(deps.privacy, {
      tokenIdentifier: tokens.admin,
      requestId: access.id,
      outcome: "granted",
      reasons: "Se entregó una copia de los datos personales registrados en CERETI.",
    }),
  );
  await audited(tokens.admin, "privacy_request:resolved", "privacy_request", access.id);
  const rectification = await submitPrivacy(RECEIVED_SUPPORT_TOKEN, "rectification");
  await review(rectification.id);
  await submitPrivacy(supportToken("review"), "objection");

  // --- Espacios: uno más disponible y uno retirado ------------------------

  const supportSpaceId = await ctx.db.insert("spaces", {
    campus: "San Francisco",
    building: "Demo",
    floor: "2",
    room: "Sala de Apoyo",
    accessConditions: [needs.accessibleRoom, needs.reducedStimulation].join("\n"),
    accessInstructions: "Ascensor junto a la entrada principal, segundo piso a la derecha.",
    isActive: true,
  });
  await ctx.db.insert("spaces", {
    campus: "San Francisco",
    building: "Demo",
    floor: "1",
    room: "Sala en Reparación",
    accessConditions: needs.accessibleRoom,
    accessInstructions: "Cerrada mientras se repara el acceso.",
    isActive: false,
  });

  await seedReportHistory(ctx, {
    studentId: historyStudentId,
    professionalId: historyProfessionalId,
    spaceId: supportSpaceId,
    today,
  });
  return true;
}

/** Corre al pasado el inicio de la versión vigente de las necesidades. */
async function backdateNeeds(
  ctx: MutationCtx,
  accompanimentId: Id<"accompaniments">,
  validFrom: number,
): Promise<void> {
  const versions = await ctx.db
    .query("accompanimentNeeds")
    .withIndex("by_accompanimentId_and_validFrom", (q) => q.eq("accompanimentId", accompanimentId))
    .take(10);
  const earliest = versions[0];
  if (earliest !== undefined && earliest.validFrom > validFrom) {
    await ctx.db.patch(earliest._id, { validFrom });
  }
}

/**
 * Historia de las ocho semanas anteriores para los reportes agregados: grupos
 * sobre el tamaño mínimo (5) que se muestran y grupos bajo él que se suprimen.
 * Pertenece a un estudiante y un profesional de apoyo sin acceso, así no
 * aparece en la agenda ni en las bandejas de las cuentas de prueba.
 */
async function seedReportHistory(
  ctx: MutationCtx,
  input: {
    studentId: Id<"users">;
    professionalId: Id<"users">;
    spaceId: Id<"spaces">;
    today: string;
  },
): Promise<void> {
  const { studentId, professionalId, spaceId, today } = input;
  const accompanimentId = await ctx.db.insert("accompaniments", {
    studentId,
    status: "closed",
    objective: "Acompañamiento del semestre anterior.",
    accessNeeds: "Sala físicamente accesible",
    closedById: professionalId,
    closedAt: agendaInstant(businessDay(today, -2), AT_16),
    closureReason: "Se cumplieron los objetivos.",
  });

  const requestOutcomes: { status: Doc<"requests">["status"]; count: number }[] = [
    { status: "accepted", count: 6 },
    { status: "closed_without_accompaniment", count: 5 },
    { status: "cancelled", count: 2 },
  ];
  let sequence = 0;
  for (const { status, count } of requestOutcomes) {
    for (let index = 0; index < count; index += 1) {
      sequence += 1;
      const createdAt = agendaInstant(businessDay(today, -3 * sequence), 9 * 60 + 30);
      const requestId = await ctx.db.insert("requests", {
        studentId,
        status,
        accessNeeds: "Sala físicamente accesible",
        createdAt,
        takenBy: professionalId,
      });
      // Primera revisión entre una y seis horas después: tiempo de espera del reporte.
      await ctx.db.insert("requestTransitions", {
        requestId,
        from: "received",
        to: "under_review",
        actorId: professionalId,
        occurredAt: createdAt + (1 + (index % 6)) * 3_600_000,
      });
    }
  }

  const appointmentOutcomes: {
    status: Doc<"appointments">["status"];
    modality: Doc<"appointments">["modality"];
    count: number;
  }[] = [
    { status: "completed", modality: "inPerson", count: 6 },
    { status: "completed", modality: "online", count: 5 },
    { status: "no_show_unjustified", modality: "online", count: 2 },
    { status: "cancelled_by_student", modality: "inPerson", count: 2 },
  ];
  sequence = 0;
  for (const { status, modality, count } of appointmentOutcomes) {
    for (let index = 0; index < count; index += 1) {
      sequence += 1;
      const startsAt = agendaInstant(businessDay(today, -2 * sequence - 1), 10 * 60);
      const appointmentId = await ctx.db.insert("appointments", {
        accompanimentId,
        studentId,
        professionalId,
        modality,
        status,
        startsAt,
        endsAt: startsAt + SLOT_MS,
        createdAt: startsAt - 7 * DAY_MS,
        ...(modality === "inPerson" ? { spaceId } : {}),
        ...(status === "cancelled_by_student"
          ? { cancelReason: "Cambio de horario de clases." }
          : {}),
      });
      await syncAppointmentProfessional(ctx, { appointmentId, professionalId });
    }
  }
}
