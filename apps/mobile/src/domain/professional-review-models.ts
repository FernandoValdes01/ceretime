import type { Accompaniment, IsoDateTime, RequestContent, RequestState } from "./request-models";

export type ProfessionalRequestAction = "startReview" | "requestInformation" | "accept";

export interface ProfessionalActionDetails {
  readonly reason?: string;
  readonly objective?: string;
}

/** Solicitud en la bandeja o en revisión; `accessNeeds` falta en la bandeja de triage. */
export interface ProfessionalRequest extends RequestContent {
  readonly id: string;
  readonly studentId: string;
  readonly status: RequestState;
  readonly createdAt: IsoDateTime;
  readonly accessNeeds?: string;
  readonly availableActions: readonly ProfessionalRequestAction[];
  readonly accompaniment?: Accompaniment;
}

// Lo que el servidor confirmó de la solicitud: el resto se conserva de la que ya mostraba la pantalla.
export type ProfessionalRequestUpdate = Pick<
  ProfessionalRequest,
  "id" | "status" | "availableActions"
> &
  Partial<ProfessionalRequest>;

export interface ProfessionalRequestActionReceipt {
  readonly request: ProfessionalRequestUpdate;
  readonly action: ProfessionalRequestAction;
  readonly message: string;
}
