import { useProfessionalAgenda, useSpaceLabels } from "../gestion/professional-agenda-data.ts";
import { useOpenRequests } from "../gestion/professional-requests-data.ts";
import { useAssignedAccompaniments } from "../gestion/practitioner-accompaniments-data.ts";
import {
  pickUpcomingAppointments,
  UPCOMING_PREVIEW_LIMIT,
  type UpcomingAppointmentsResult,
} from "../shared/upcoming-appointments.ts";
import { useNow } from "../shared/use-now.ts";

/**
 * Lecturas del inicio del Profesional (TI2-177).
 *
 * El inicio resume lo que hay que atender con las mismas lecturas de cada
 * sección: la agenda, la bandeja de triage y los acompañamientos asignados.
 * No hay consultas nuevas ni reglas propias: solo se elige cuánto mostrar.
 */

/** Cuántos elementos resume cada bloque del inicio. */
export const HOME_PREVIEW_LIMIT = UPCOMING_PREVIEW_LIMIT;

/**
 * Próximas atenciones de la agenda, elegidas con la misma regla que el inicio
 * del Estudiante (`pickUpcomingAppointments`).
 */
export function useProfessionalUpcoming(attempt: number): UpcomingAppointmentsResult | undefined {
  const result = useProfessionalAgenda(attempt);
  const labels = useSpaceLabels();
  const now = useNow();

  if (result === undefined) return undefined;
  if (result.status === "empty") return { status: "ok", appointments: [] };
  if (result.status !== "ok") return result;

  return { status: "ok", appointments: pickUpcomingAppointments(result.appointments, now, labels) };
}

/** Primeras solicitudes de la bandeja de triage. */
export function useTriagePreview() {
  return useOpenRequests(null, HOME_PREVIEW_LIMIT);
}

/** Primera página de acompañamientos asignados; el inicio muestra los primeros. */
export function useAccompanimentsPreview() {
  return useAssignedAccompaniments(undefined);
}
