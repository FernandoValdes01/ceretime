import { describe, expect, test } from "vitest";
import type { AppointmentStatus } from "../../domain/appointments/appointment";
import {
  APPOINTMENT_REMINDER_LEAD_MS,
  type NotificationEvent,
} from "../../domain/notifications/notification";
import {
  REMINDED_APPOINTMENT_STATUSES,
  sendDueAppointmentReminders,
  type UpcomingAppointmentRow,
  type UpcomingAppointmentsReader,
} from "./reminders";

/** Lunes 2026-10-26 12:00 UTC, instante fijo del barrido. */
const NOW = Date.UTC(2026, 9, 26, 12);
const HOUR = 60 * 60 * 1000;

/** Horario fijado una semana antes del barrido, salvo que la prueba diga otra cosa. */
const SCHEDULED_WEEK_BEFORE = NOW - 7 * APPOINTMENT_REMINDER_LEAD_MS;

function row(id: string, status: AppointmentStatus, startAt: number): UpcomingAppointmentRow {
  return {
    id,
    studentId: `student-${id}`,
    professionalId: "pro-1",
    status,
    startAt,
    scheduledAt: SCHEDULED_WEEK_BEFORE,
    studentIsDemoAccount: false,
  };
}

/** Lector que filtra como el índice: estado e intervalo `(after, until]`, en lotes. */
function fakeReader(rows: readonly UpcomingAppointmentRow[]): UpcomingAppointmentsReader & {
  readonly calls: { readonly status: AppointmentStatus; readonly cursor: string | null }[];
} {
  const calls: { readonly status: AppointmentStatus; readonly cursor: string | null }[] = [];
  return {
    calls,
    listUpcomingAppointments: async ({ status, after, until, cursor, limit }) => {
      calls.push({ status, cursor });
      const matching = rows.filter(
        (candidate) =>
          candidate.status === status && candidate.startAt > after && candidate.startAt <= until,
      );
      const start = cursor === null ? 0 : Number(cursor);
      const page = matching.slice(start, start + limit);
      const end = start + page.length;
      return { rows: page, cursor: String(end), isDone: end >= matching.length };
    },
  };
}

function fakeNotifications() {
  const events: NotificationEvent[] = [];
  return {
    events,
    record: async (batch: readonly NotificationEvent[]) => void events.push(...batch),
  };
}

async function sweepAll(reader: UpcomingAppointmentsReader, now = NOW) {
  const notifications = fakeNotifications();
  let position: { statusIndex: number; cursor: string | null } | null = {
    statusIndex: 0,
    cursor: null,
  };
  while (position !== null) {
    const result = await sendDueAppointmentReminders(
      {
        appointments: reader,
        notifications,
        internalNotifications: fakeNotifications(),
        now: () => now,
      },
      { ...position, limit: 1 },
    );
    position = result.next === null ? null : { ...result.next };
  }
  return notifications.events;
}

describe("recordatorio de atenciones vigentes", () => {
  test("recuerda al Estudiante las atenciones programadas y reagendadas del próximo día", async () => {
    const events = await sweepAll(
      fakeReader([
        row("a", "scheduled", NOW + 2 * HOUR),
        row("b", "rescheduled", NOW + APPOINTMENT_REMINDER_LEAD_MS),
        row("c", "scheduled", NOW + APPOINTMENT_REMINDER_LEAD_MS + 1),
      ]),
    );

    expect(events.map((event) => [event.recipientId, event.kind])).toEqual([
      ["student-a", "appointment_reminder"],
      ["student-b", "appointment_reminder"],
    ]);
  });

  test("una atención cancelada, realizada o ya iniciada no se recuerda", async () => {
    const reader = fakeReader([
      row("cancelada", "cancelled_by_student", NOW + HOUR),
      row("cerrada", "cancelled_by_cereti", NOW + HOUR),
      row("realizada", "completed", NOW + HOUR),
      row("iniciada", "scheduled", NOW),
    ]);

    expect(await sweepAll(reader)).toEqual([]);
    expect(new Set(reader.calls.map((call) => call.status))).toEqual(
      new Set(REMINDED_APPOINTMENT_STATUSES),
    );
  });

  test("la clave del recordatorio depende del horario: otro barrido la repite y otro horario la cambia", async () => {
    const original = row("a", "scheduled", NOW + 3 * HOUR);
    const [first] = await sweepAll(fakeReader([original]));
    const [repeated] = await sweepAll(fakeReader([original]), NOW + HOUR);
    const [moved] = await sweepAll(fakeReader([{ ...original, startAt: NOW + 5 * HOUR }]));

    expect(first?.occurredAt).toBe(original.startAt - APPOINTMENT_REMINDER_LEAD_MS);
    expect(repeated).toEqual(first);
    expect(moved?.occurredAt).toBe(NOW + 5 * HOUR - APPOINTMENT_REMINDER_LEAD_MS);
  });

  test("un horario fijado con menos de un día recuerda desde que se fijó, no antes", async () => {
    const bookedLate = { ...row("a", "scheduled", NOW + 3 * HOUR), scheduledAt: NOW - HOUR };
    const [reminder] = await sweepAll(fakeReader([bookedLate]));
    const [repeated] = await sweepAll(fakeReader([bookedLate]), NOW + HOUR);

    expect(reminder?.occurredAt).toBe(NOW - HOUR);
    expect(repeated).toEqual(reminder);
  });

  test("recorre todos los lotes de cada estado antes de terminar", async () => {
    const reader = fakeReader([
      row("a", "scheduled", NOW + HOUR),
      row("b", "scheduled", NOW + 2 * HOUR),
      row("c", "rescheduled", NOW + 3 * HOUR),
    ]);

    expect(await sweepAll(reader)).toHaveLength(3);
    expect(reader.calls).toEqual([
      { status: "scheduled", cursor: null },
      { status: "scheduled", cursor: "1" },
      { status: "rescheduled", cursor: null },
    ]);
  });

  test("una cuenta de prueba recibe su recordatorio solo en la bandeja, sin correo ni push", async () => {
    const notifications = fakeNotifications();
    const internalNotifications = fakeNotifications();
    await sendDueAppointmentReminders(
      {
        appointments: fakeReader([
          row("real", "scheduled", NOW + 3 * HOUR),
          { ...row("demo", "scheduled", NOW + 4 * HOUR), studentIsDemoAccount: true },
        ]),
        notifications,
        internalNotifications,
        now: () => NOW,
      },
      { statusIndex: 0, cursor: null, limit: 10 },
    );

    expect(notifications.events.map((event) => event.recipientId)).toEqual(["student-real"]);
    expect(internalNotifications.events.map((event) => event.recipientId)).toEqual([
      "student-demo",
    ]);
  });

  test("un estado fuera del recorrido termina sin leer", async () => {
    const reader = fakeReader([]);
    const result = await sendDueAppointmentReminders(
      {
        appointments: reader,
        notifications: fakeNotifications(),
        internalNotifications: fakeNotifications(),
        now: () => NOW,
      },
      { statusIndex: REMINDED_APPOINTMENT_STATUSES.length, cursor: null, limit: 10 },
    );
    expect(result).toEqual({ reminded: 0, next: null });
    expect(reader.calls).toEqual([]);
  });
});
