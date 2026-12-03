import {
  AGENDA_TIME_ZONE,
  civilDateOfInstant,
  civilWeekday,
  midnightToEpochMs,
} from "../../../../../convex/domain/index.ts";
import type { RequestGeneralAvailability } from "./request-context-labels.ts";

const MINUTE_MS = 60_000;

/**
 * Si un horario cae dentro de la disponibilidad general que el Estudiante
 * indicó en su solicitud: el día de la semana está entre los elegidos (sin
 * días elegidos, cualquiera sirve) y, si dio un rango horario, el horario
 * empieza y termina dentro de él. Se lee en la zona de la agenda, como el
 * resto de las horas de la Web.
 *
 * Solo ordena lo que el Profesional ve al coordinar: no filtra ni decide si
 * el horario se puede reservar, eso lo resuelve el Backend.
 */
export function isWithinStudentAvailability(
  slot: { readonly startAt: number; readonly endAt: number },
  availability: RequestGeneralAvailability,
): boolean {
  const date = civilDateOfInstant(slot.startAt, AGENDA_TIME_ZONE);
  const weekdays = availability.preferredWeekdays;
  if (weekdays.length > 0 && !weekdays.includes(civilWeekday(date))) {
    return false;
  }
  const range = availability.preferredTimeRange;
  if (range === undefined) {
    return true;
  }
  const midnight = midnightToEpochMs(date, AGENDA_TIME_ZONE);
  const startMinute = (slot.startAt - midnight) / MINUTE_MS;
  const endMinute = (slot.endAt - midnight) / MINUTE_MS;
  return startMinute >= minutesOf(range.from) && endMinute <= minutesOf(range.to);
}

/** Minutos desde la medianoche de una hora `HH:MM`. */
function minutesOf(time: string): number {
  const [hours = "0", minutes = "0"] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
}
