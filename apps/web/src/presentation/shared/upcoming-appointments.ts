import type { AgendaAppointment } from "../../application/agenda/agenda-port.ts";
import { isAppointmentUpcoming } from "../estudiante/student-appointment-changes.ts";

/** Cuántas atenciones próximas resume un inicio; el resto está en su sección. */
export const UPCOMING_PREVIEW_LIMIT = 3;

export type UpcomingAppointment = {
  readonly appointment: AgendaAppointment;
  readonly spaceLabel: string | undefined;
};

/** Desenlace de la lectura de próximas atenciones de un inicio. */
export type UpcomingAppointmentsResult =
  | { readonly status: "ok"; readonly appointments: ReadonlyArray<UpcomingAppointment> }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly message: string };

/**
 * Próximas atenciones de un inicio (TI2-177), compartida por el Estudiante y
 * el Profesional: las que aún pueden realizarse según el dominio y no
 * empezaron, de la más cercana a la más lejana, con la etiqueta de su sala.
 * No decide permisos: recibe solo lo que el Backend ya entregó.
 */
export function pickUpcomingAppointments(
  appointments: ReadonlyArray<AgendaAppointment>,
  now: number,
  spaceLabels: ReadonlyMap<string, string>,
): ReadonlyArray<UpcomingAppointment> {
  return appointments
    .filter(
      (appointment) => isAppointmentUpcoming(appointment.status) && appointment.startAt >= now,
    )
    .toSorted((first, second) => first.startAt - second.startAt)
    .slice(0, UPCOMING_PREVIEW_LIMIT)
    .map((appointment) => ({
      appointment,
      spaceLabel:
        appointment.spaceId === undefined ? undefined : spaceLabels.get(appointment.spaceId),
    }));
}
