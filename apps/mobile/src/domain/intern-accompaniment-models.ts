import type { AccompanimentStatus } from "../../../../convex/domain/accompaniments/accompaniment";

export type InternAccompanimentStatus = AccompanimentStatus;

export interface SharedFollowUp {
  readonly appointmentId: string;
  readonly appointmentStartsAt: number;
  readonly agreements: readonly { readonly description: string }[];
  readonly tasks: readonly { readonly description: string }[];
  readonly nextSteps: string;
}

/** Proyección del acompañamiento asignado al Practicante. */
export interface InternAccompaniment {
  readonly id: string;
  readonly objective: string;
  readonly status: InternAccompanimentStatus;
  readonly followUp?: readonly SharedFollowUp[];
  readonly view: "minimized";
}
