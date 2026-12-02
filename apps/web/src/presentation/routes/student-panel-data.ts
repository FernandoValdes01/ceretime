import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import {
  agendaRangeAt,
  useSpaceLabels,
  useStudentAppointments,
} from "../estudiante/student-appointments-page-data.ts";
import { useSessionState } from "../session/session-state.ts";
import {
  pickUpcomingAppointments,
  type UpcomingAppointmentsResult,
} from "../shared/upcoming-appointments.ts";
import { useNow } from "../shared/use-now.ts";

/**
 * Lecturas del panel del Estudiante (Presentación web).
 *
 * Cableado delgado, un hook por recurso: consume solo queries públicas ya
 * existentes. Cada query responde `undefined` mientras carga y la
 * autorización vive en Convex. Separarlas permite que cada sección del panel
 * cargue y falle por su cuenta.
 */
/** La sesión tiene un solo responsable (TI4-70): `useSessionState`. */
export function useStudentSession() {
  return useSessionState();
}

export function useStudentRequests() {
  return useQuery(api.presentation.requests.listOwnRequests, {
    paginationOpts: { numItems: 5, cursor: null },
  });
}

export function useStudentAccompaniments() {
  return useQuery(api.presentation.accompaniments.listOwnedAccompaniments, {
    paginationOpts: { numItems: 5, cursor: null },
  });
}

/**
 * Próximas atenciones del inicio (TI2-177). Reutiliza la misma lectura de la
 * pantalla Atenciones en su período vigente; qué resumir lo decide
 * `pickUpcomingAppointments`, compartida con el inicio del Profesional.
 */
export function useStudentUpcomingAppointments(
  attempt: number,
): UpcomingAppointmentsResult | undefined {
  const [openedAt] = useState(() => Date.now());
  const now = useNow();
  const result = useStudentAppointments(attempt, agendaRangeAt(openedAt));
  const { labels } = useSpaceLabels();

  if (result === undefined) return undefined;
  if (result.status === "empty") return { status: "ok", appointments: [] };
  if (result.status !== "ok") return result;

  return { status: "ok", appointments: pickUpcomingAppointments(result.appointments, now, labels) };
}
