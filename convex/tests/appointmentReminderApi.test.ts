/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, onTestFinished, test, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { APPOINTMENT_REMINDER_LEAD_MS } from "../domain/notifications/notification";
import schema from "../schema";

const modules = import.meta.glob("../**/*.ts");

const ISSUER = "https://accounts.google.com";
const HOUR = 60 * 60 * 1000;
const API_TEST_TIMEOUT_MS = 20_000;

/** Domingo 2026-11-01 12:00 UTC: un mes antes de la atención. */
const BOOKED_AT = Date.UTC(2026, 10, 1, 12);
/** Martes 2026-12-01 16:00 UTC, dentro del bloque ficticio de los martes. */
const START_AT = Date.UTC(2026, 11, 1, 16);
const END_AT = START_AT + HOUR;

/**
 * Fija solo `Date` en `instant` hasta que termine la prueba. Los
 * temporizadores siguen reales para no detener `convex-test`.
 */
function fixDateAt(instant: number): void {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(instant);
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

function identityFor(subject: string, email: string) {
  return {
    subject,
    issuer: ISSUER,
    tokenIdentifier: `${ISSUER}|${subject}`,
    email,
    name: "Ficticio",
  };
}

async function seedUser(
  t: ReturnType<typeof convexTest>,
  subject: string,
  role: Doc<"users">["role"],
): Promise<Id<"users">> {
  return await t.run(async (ctx) =>
    ctx.db.insert("users", {
      email: `${subject}@uct.cl`,
      fullName: "Ficticio",
      role,
      institutionalStatus: "enabled",
      accountStatus: "active",
      tokenIdentifier: `${ISSUER}|${subject}`,
    }),
  );
}

/** Estudiante con acompañamiento activo y una Profesional con bloque en línea los martes. */
async function seedAgenda(t: ReturnType<typeof convexTest>, label: string) {
  const studentSubject = `recordatorio-est-${label}`;
  const pro = await seedUser(t, `recordatorio-pro-${label}`, "professional");
  const student = await seedUser(t, studentSubject, "student");
  const accompanimentId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("accompaniments", {
      studentId: student,
      status: "active",
      objective: "Objetivo ficticio",
      accessNeeds: "",
    });
    await ctx.db.insert("accompanimentAssignments", {
      accompanimentId: id,
      userId: pro,
      assignedRole: "professional",
      status: "active",
    });
    await ctx.db.insert("availabilityBlocks", {
      professionalId: pro,
      weekday: 2,
      startMinute: 0,
      endMinute: 24 * 60,
      slotMinutes: 60,
      modality: "online",
      isActive: true,
    });
    return id;
  });
  const asStudent = t.withIdentity(identityFor(studentSubject, `${studentSubject}@alu.uct.cl`));
  const booked = await asStudent.mutation(api.presentation.appointments.bookAppointment, {
    accompanimentId,
    professionalId: pro,
    modality: "online",
    startAt: START_AT,
    endAt: END_AT,
    version: "v1",
  });
  return { pro, student, asStudent, appointmentId: booked.appointmentId };
}

/** Corre el barrido completo, estado por estado, como lo encadena el cron. */
async function sweep(t: ReturnType<typeof convexTest>): Promise<void> {
  for (let statusIndex = 0; statusIndex < 2; statusIndex += 1) {
    await t.mutation(internal.operations.appointments.sendDueAppointmentReminders, {
      statusIndex,
      cursor: null,
    });
  }
}

async function remindersOf(t: ReturnType<typeof convexTest>, appointmentId: string) {
  return await t.run(async (ctx) => {
    const events = await ctx.db.query("notificationEvents").take(100);
    return events
      .filter((event) => event.kind === "appointment_reminder")
      .filter((event) => event.appointmentId === appointmentId)
      .map((event) => ({ recipientId: event.recipientId, occurredAt: event.occurredAt }));
  });
}

test(
  "el Estudiante recibe un recordatorio por horario vigente, también al reagendar",
  async () => {
    fixDateAt(BOOKED_AT);
    const t = convexTest(schema, modules);
    const agenda = await seedAgenda(t, "reagendar");

    // Un mes antes todavía no corresponde recordar.
    await sweep(t);
    expect(await remindersOf(t, agenda.appointmentId)).toEqual([]);

    vi.setSystemTime(START_AT - 3 * HOUR);
    await sweep(t);
    await sweep(t);
    expect(await remindersOf(t, agenda.appointmentId)).toEqual([
      { recipientId: agenda.student, occurredAt: START_AT - APPOINTMENT_REMINDER_LEAD_MS },
    ]);

    // Al reagendar, el horario nuevo tiene su propio recordatorio. Como se fijó
    // con menos de un día de anticipación, queda en la bandeja desde ese momento.
    const rescheduledAt = START_AT - 3 * HOUR;
    const newStart = START_AT + 4 * HOUR;
    await agenda.asStudent.mutation(api.presentation.appointments.rescheduleAppointment, {
      appointmentId: agenda.appointmentId,
      professionalId: agenda.pro,
      modality: "online",
      startAt: newStart,
      endAt: newStart + HOUR,
      version: "v1",
    });
    await sweep(t);
    expect(await remindersOf(t, agenda.appointmentId)).toEqual([
      { recipientId: agenda.student, occurredAt: START_AT - APPOINTMENT_REMINDER_LEAD_MS },
      { recipientId: agenda.student, occurredAt: rescheduledAt },
    ]);
  },
  API_TEST_TIMEOUT_MS,
);

test(
  "una atención cancelada no se recuerda",
  async () => {
    fixDateAt(BOOKED_AT);
    const t = convexTest(schema, modules);
    const agenda = await seedAgenda(t, "cancela");
    await agenda.asStudent.mutation(api.presentation.appointments.cancelAppointment, {
      appointmentId: agenda.appointmentId,
      version: "v1",
    });

    vi.setSystemTime(START_AT - 3 * HOUR);
    await sweep(t);
    expect(await remindersOf(t, agenda.appointmentId)).toEqual([]);
  },
  API_TEST_TIMEOUT_MS,
);

test(
  "una cuenta de la muestra de prueba recibe el recordatorio sin correo ni push",
  async () => {
    fixDateAt(BOOKED_AT);
    const t = convexTest(schema, modules);
    const real = await seedAgenda(t, "real");
    const demo = await seedAgenda(t, "demo");
    // La muestra de #239 usa cuentas `demo.*`; sus avisos no generan correos.
    await t.run(async (ctx) => {
      await ctx.db.patch(demo.student, { email: "demo.apoyo9@alu.uct.cl" });
    });

    vi.setSystemTime(START_AT - 3 * HOUR);
    await sweep(t);

    const deliveriesOf = async (appointmentId: string) =>
      await t.run(async (ctx) => {
        const events = (await ctx.db.query("notificationEvents").take(100)).filter(
          (event) => event.kind === "appointment_reminder" && event.appointmentId === appointmentId,
        );
        const deliveries = await ctx.db.query("notificationDeliveries").take(100);
        return {
          reminders: events.length,
          deliveries: deliveries.filter((delivery) =>
            events.some((event) => event._id === delivery.eventId),
          ).length,
        };
      });
    expect(await deliveriesOf(real.appointmentId)).toEqual({ reminders: 1, deliveries: 1 });
    expect(await deliveriesOf(demo.appointmentId)).toEqual({ reminders: 1, deliveries: 0 });
  },
  API_TEST_TIMEOUT_MS,
);
