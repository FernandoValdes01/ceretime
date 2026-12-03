import {
  findRequestTransition,
  RESPONSE_REQUEST_TRANSITIONS,
  type AccompanimentRequestContent,
} from "../../../../convex/domain/index";
import type { Accompaniment, IsoDateTime, RequestContent, RequestState } from "./request-models";

export interface StudentIdentity {
  // Identidad de sesión; los endpoints de solicitudes y acompañamientos no la entregan.
  readonly id: string;
  readonly displayName: string;
  readonly email: string;
}

/** Solicitud propia del Estudiante: el listado trae lo básico y el detalle suma el contenido. */
export interface StudentRequest extends RequestContent {
  readonly id: string;
  readonly status: RequestState;
  readonly createdAt: IsoDateTime;
  readonly accessNeeds: string;
}

/**
 * Acciones que la pantalla ofrece al Estudiante, leídas de la tabla de transiciones del dominio
 * común. Solo decide qué botones mostrar: el servidor sigue autorizando cada intento.
 */
export function studentRequestActionsFor(status: RequestState) {
  return {
    respondToInformationRequest: RESPONSE_REQUEST_TRANSITIONS.some(({ from }) => from === status),
    cancelRequest: findRequestTransition(status, "cancelled") !== undefined,
  } as const;
}

export interface StudentAreaSnapshot {
  readonly student: StudentIdentity;
  readonly requests: readonly StudentRequest[];
  readonly accompaniments: readonly Accompaniment[];
}

/** Contenido del formulario, con la forma completa que recibe `createRequest`. */
export type SubmitStudentRequestCommand = Readonly<AccompanimentRequestContent>;

// createRequest: `_id` pasa a `requestId` y `createdAt` a `receivedAt`.
export interface StudentRequestSubmissionReceipt {
  readonly requestId: string;
  readonly receivedAt: IsoDateTime;
}
