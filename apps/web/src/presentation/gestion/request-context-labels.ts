import { WEEKDAY_OPTIONS } from "../estudiante/student-request-draft.ts";
import { availabilityModalityLabel } from "./professional-availability-labels.ts";

/**
 * Textos del contexto que el Estudiante entrega en su solicitud, para la
 * bandeja y el detalle del Profesional. Solo presentan lo que llega del
 * Backend; qué campos viajan en cada vista lo decide `getRequest` y
 * `listOpenRequests`.
 */

/** Disponibilidad general tal como la entrega el contrato. */
export type RequestGeneralAvailability = {
  readonly preferredWeekdays: ReadonlyArray<number>;
  readonly preferredTimeRange?: { readonly from: string; readonly to: string };
};

/** Canal de procedencia de la solicitud. */
export type RequestProvenanceChannel = "student" | "official_channel";

/**
 * Días en el orden de la semana chilena y, si hay, el rango horario:
 * «Lunes, Miércoles y Viernes · de 14:00 a 18:00».
 */
export function generalAvailabilityLabel(availability: RequestGeneralAvailability): string {
  const days = WEEKDAY_OPTIONS.filter((day) =>
    availability.preferredWeekdays.includes(day.value),
  ).map((day) => day.label);
  const dayText =
    days.length === 0
      ? "Sin días indicados"
      : days.length === 1
        ? days[0]
        : `${days.slice(0, -1).join(", ")} y ${days[days.length - 1]}`;
  const range = availability.preferredTimeRange;
  return range === undefined ? dayText : `${dayText} · de ${range.from} a ${range.to}`;
}

/** Modalidad preferida en palabras. */
export function modalityPreferenceLabel(modality: string): string {
  return availabilityModalityLabel(modality);
}

/** Quién originó la solicitud, o `null` si el canal no se conoce. */
export function provenanceLabel(channel: RequestProvenanceChannel | undefined): string | null {
  switch (channel) {
    case "official_channel":
      return "Registrada por CERETI desde un canal oficial";
    case "student":
      return "Enviada por el estudiante";
    default:
      return null;
  }
}
