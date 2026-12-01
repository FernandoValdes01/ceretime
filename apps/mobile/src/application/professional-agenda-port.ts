// Puerto de lectura de la agenda diaria del Profesional.
import type { ProfessionalAgendaDayViewModel } from "./professional-agenda-view-models";

/** Adapter reemplazable para leer la agenda del Profesional. */
export interface ProfessionalFollowUpDraft {
  readonly agreements: readonly string[];
  readonly tasks: readonly string[];
  readonly nextSteps: string;
  readonly internalNote: string;
}

export interface ProfessionalAgendaReader {
  recordAttendance?(appointmentId: string, outcome: "completed" | "no_show"): Promise<void>;
  hasFollowUp?(appointmentId: string): Promise<boolean>;
  saveFollowUp?(appointmentId: string, draft: ProfessionalFollowUpDraft): Promise<void>;
  readProfessionalAgenda(dayOffset?: number): Promise<ProfessionalAgendaDayViewModel>;
}
