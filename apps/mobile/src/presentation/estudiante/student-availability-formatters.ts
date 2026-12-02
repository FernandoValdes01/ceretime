import { addCivilDays } from "../../../../../convex/domain/calendar/civil_days";
import { AGENDA_TIME_ZONE } from "../../../../../convex/domain/availability/availability";
import type { SpaceFields } from "../../../../../convex/domain/spaces/space";
import type { AvailableSlot } from "../../application/student-availability-port";

const dayFormat = new Intl.DateTimeFormat("es-CL", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: AGENDA_TIME_ZONE,
});
const timeFormat = new Intl.DateTimeFormat("es-CL", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: AGENDA_TIME_ZONE,
});
const civilDateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: AGENDA_TIME_ZONE });

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** «Jueves 5 de noviembre»: el día de un horario en la zona de CERETI. */
export const formatSlotDay = (startAt: number) => capitalize(dayFormat.format(startAt));

/** «10:00 a 11:00». */
export const formatSlotTimes = (slot: Pick<AvailableSlot, "startAt" | "endAt">) =>
  `${timeFormat.format(slot.startAt)} a ${timeFormat.format(slot.endAt)}`;

export const formatSlotModality = (modality: AvailableSlot["modality"]) =>
  modality === "online" ? "En línea" : "Presencial";

/** Ubicación de una sala, de lo general a lo particular. */
export const formatSpaceLocation = (space: SpaceFields) =>
  `${space.campus}, ${space.building}, piso ${space.floor}, sala ${space.room}`;

/** Lugar que se muestra en la lista: la sala si es presencial, «En línea» si no. */
export const formatSlotPlace = (slot: AvailableSlot) =>
  slot.space ? formatSpaceLocation(slot.space) : "El enlace se informa antes de la atención";

/** Fecha civil `YYYY-MM-DD` en la zona de CERETI, `daysFromNow` días después de `now`. */
export function civilDate(now: number, daysFromNow = 0): string {
  return addCivilDays(civilDateFormat.format(now), daysFromNow);
}
