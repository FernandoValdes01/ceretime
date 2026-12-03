import { SPRINT_1_REQUEST_TRANSITIONS } from "../../../../convex/domain/index";
import type { Accompaniment, IsoDateTime, RequestContent, RequestState } from "./request-models";

export type ProfessionalRequestAction = "startReview" | "requestInformation" | "accept";

/** Bandeja abierta de solicitudes sin tomar, o solicitudes que el Profesional ya tomó. */
export type ProfessionalRequestScope = "open" | "authorized";

// Estado al que lleva cada acción. Las tres son los avances de Sprint 1 del dominio común: buscar solo
// ahí evita confundir tomar con la respuesta del Estudiante, que también vuelve a `under_review`.
const ACTION_TARGETS = {
  startReview: "under_review",
  requestInformation: "awaiting_information_or_acceptance",
  accept: "accepted",
} as const satisfies Record<ProfessionalRequestAction, RequestState>;

// Quién intenta cada transición no está en la tabla: desde la bandeja solo se toma, y revisar exige la toma.
const ACTIONS_BY_SCOPE = {
  open: ["startReview"],
  authorized: ["requestInformation", "accept"],
} as const satisfies Record<ProfessionalRequestScope, readonly ProfessionalRequestAction[]>;

/** Acciones que la pantalla ofrece al Profesional; el servidor sigue autorizando cada intento. */
export function professionalRequestActionsFor(
  scope: ProfessionalRequestScope,
  status: RequestState,
): readonly ProfessionalRequestAction[] {
  return ACTIONS_BY_SCOPE[scope].filter((action) =>
    SPRINT_1_REQUEST_TRANSITIONS.some(
      ({ from, to }) => from === status && to === ACTION_TARGETS[action],
    ),
  );
}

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
