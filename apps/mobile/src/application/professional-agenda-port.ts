// Puerto de lectura de la agenda diaria del Profesional.
import type { ProfessionalAgendaDayViewModel } from "./professional-agenda-view-models";

/** Seguimiento que el Profesional escribe para una atención realizada o con inasistencia. */
export interface ProfessionalFollowUpDraft {
  readonly agreements: readonly string[];
  readonly tasks: readonly string[];
  readonly nextSteps: string;
  readonly internalNote: string;
}

/** Adapter reemplazable para leer la agenda del Profesional; las escrituras solo existen con Convex. */
export interface ProfessionalAgendaReader {
  recordAttendance?(appointmentId: string, outcome: "completed" | "no_show"): Promise<void>;
  hasFollowUp?(appointmentId: string): Promise<boolean>;
  saveFollowUp?(appointmentId: string, draft: ProfessionalFollowUpDraft): Promise<void>;
  readProfessionalAgenda(dayOffset?: number): Promise<ProfessionalAgendaDayViewModel>;
}
