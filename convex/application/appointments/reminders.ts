import {
  APPOINTMENT_STATUS_VALUES,
  isCalendarActionableStatus,
  type AppointmentStatus,
} from "../../domain/appointments/appointment";
import {
  APPOINTMENT_REMINDER_LEAD_MS,
  isAppointmentReminderDue,
  notificationEventsForReminder,
} from "../../domain/notifications/notification";
import type { NotificationEventRecorder } from "../notifications/ports";

/**
 * Recordatorio de las atenciones vigentes.
 *
 * Un barrido periódico, no un envío programado en cada reserva: así el
 * recordatorio siempre sigue el horario vigente. Al reagendar, el horario
 * nuevo tiene su propio recordatorio y el anterior ya no se encuentra; al
 * cancelar, la atención deja de estar vigente y no se recuerda. El aviso solo
 * referencia la atención: el detalle se lee en la sesión.
 */

/** Estados que se recuerdan, en el orden en que el barrido los recorre. */
export const REMINDED_APPOINTMENT_STATUSES: readonly AppointmentStatus[] =
  APPOINTMENT_STATUS_VALUES.filter(isCalendarActionableStatus);

/** Atención próxima con los participantes que la política de avisos necesita. */
export interface UpcomingAppointmentRow {
  readonly id: string;
  readonly studentId: string;
  readonly professionalId: string;
  readonly additionalProfessionalIds?: readonly string[];
  readonly status: AppointmentStatus;
  readonly startAt: number;
  /** Cuándo se fijó el horario vigente: la reserva o el último reagendamiento. */
  readonly scheduledAt: number;
  /**
   * Verdadero cuando el Estudiante es una cuenta de la muestra de prueba
   * (`isDemoEmail`): su recordatorio queda en la bandeja sin correo ni push.
   */
  readonly studentIsDemoAccount: boolean;
}

export interface UpcomingAppointmentsReader {
  /** Atenciones del estado que empiezan después de `after` y hasta `until`, por inicio. */
  listUpcomingAppointments(input: {
    readonly status: AppointmentStatus;
    readonly after: number;
    readonly until: number;
    readonly cursor: string | null;
    readonly limit: number;
  }): Promise<{
    readonly rows: readonly UpcomingAppointmentRow[];
    readonly cursor: string | null;
    readonly isDone: boolean;
  }>;
}

export interface SendDueAppointmentRemindersDeps {
  readonly appointments: UpcomingAppointmentsReader;
  /** Registro que encola correo y push. */
  readonly notifications: NotificationEventRecorder;
  /**
   * Registro solo en la bandeja, sin despacho externo, para las cuentas de la
   * muestra de prueba: sus avisos nunca generan correos (`acceso-de-prueba.md`).
   */
  readonly internalNotifications: NotificationEventRecorder;
  /** Reloj del servidor; las pruebas lo fijan. */
  readonly now?: () => number;
}

/** Posición del barrido: índice del estado en curso y cursor dentro de él. */
export interface ReminderSweepPosition {
  readonly statusIndex: number;
  readonly cursor: string | null;
}

export interface SendDueAppointmentRemindersResult {
  readonly reminded: number;
  /** Dónde sigue el barrido, o `null` si ya recorrió todos los estados. */
  readonly next: ReminderSweepPosition | null;
}

/**
 * Registra el recordatorio de las atenciones vigentes que empiezan dentro de
 * la anticipación, un lote por llamada. El registro de avisos descarta el que
 * ya existe para ese horario, así que repetir el barrido no reenvía nada.
 */
export async function sendDueAppointmentReminders(
  deps: SendDueAppointmentRemindersDeps,
  input: ReminderSweepPosition & { readonly limit: number },
): Promise<SendDueAppointmentRemindersResult> {
  const status = REMINDED_APPOINTMENT_STATUSES[input.statusIndex];
  if (status === undefined) return { reminded: 0, next: null };

  const now = deps.now === undefined ? Date.now() : deps.now();
  const page = await deps.appointments.listUpcomingAppointments({
    status,
    after: now,
    until: now + APPOINTMENT_REMINDER_LEAD_MS,
    cursor: input.cursor,
    limit: input.limit,
  });

  let reminded = 0;
  for (const row of page.rows) {
    if (!isAppointmentReminderDue(row, now)) continue;
    const recorder = row.studentIsDemoAccount ? deps.internalNotifications : deps.notifications;
    await recorder.record(
      notificationEventsForReminder(
        {
          appointmentId: row.id,
          studentId: row.studentId,
          professionalId: row.professionalId,
          ...(row.additionalProfessionalIds === undefined
            ? {}
            : { additionalProfessionalIds: row.additionalProfessionalIds }),
        },
        row,
      ),
    );
    reminded += 1;
  }

  if (!page.isDone) {
    return { reminded, next: { statusIndex: input.statusIndex, cursor: page.cursor } };
  }
  const nextIndex = input.statusIndex + 1;
  return {
    reminded,
    next:
      nextIndex < REMINDED_APPOINTMENT_STATUSES.length
        ? { statusIndex: nextIndex, cursor: null }
        : null,
  };
}
