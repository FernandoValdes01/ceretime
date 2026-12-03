// Traductores entre las respuestas de Convex (`_id`, timestamps) y los modelos de la app (`id`, ISO).
import type {
  StudentRequest,
  StudentRequestSubmissionReceipt,
} from "../domain/student-area-models";
import type { Accompaniment, RequestContent, RequestState } from "../domain/request-models";
import type {
  ProfessionalRequest,
  ProfessionalRequestAction,
  ProfessionalActionDetails,
} from "../domain/professional-review-models";
import type {
  AcceptRequestArgs,
  BackendAuthorizedRequest,
  BackendCreatedRequest,
  BackendOpenRequest,
  BackendRequestDetail,
  BackendStudentAccompaniment,
  BackendStudentRequest,
  BackendTakenRequest,
  RequestAdditionalInformationArgs,
  TakeRequestArgs,
} from "./backend-contracts";

export interface BackendProfessionalRequestResponses {
  readonly open: BackendOpenRequest[];
  readonly authorized: BackendAuthorizedRequest[];
}

export type ProfessionalActionMapping =
  | { readonly kind: "takeRequest"; readonly args: TakeRequestArgs }
  | {
      readonly kind: "requestAdditionalInformation";
      readonly args: RequestAdditionalInformationArgs;
    }
  | { readonly kind: "acceptRequest"; readonly args: AcceptRequestArgs }
  | {
      readonly kind: "unsupported";
      readonly reason: "reason_required" | "objective_required";
    };

function toIsoDateTime(timestamp: number): string {
  return new Date(timestamp).toISOString();
}

// Omite lo que la operación no trajo: una respuesta parcial se combina sobre la vista previa y un
// `undefined` explícito borraría lo que la pantalla ya mostraba.
function withoutMissing<T extends object>(
  fields: T,
): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };
}

/** Contenido que trae la operación leída; el listado y la bandeja omiten parte, el detalle lo trae todo. */
function requestContentOf(
  request: Partial<Pick<BackendRequestDetail, keyof RequestContent | "accessNeeds">>,
) {
  return withoutMissing({
    needSummary: request.needSummary,
    expectedOutcome: request.expectedOutcome,
    accessNeeds: request.accessNeeds,
    modalityPreference: request.modalityPreference,
    generalAvailability: request.generalAvailability,
    preferredAccessibleInformationChannel: request.preferredAccessibleInformationChannel,
    informationRequest: request.informationRequest,
    informationResponse: request.informationResponse,
    closureReason: request.closureReason,
  } satisfies RequestContent & { readonly accessNeeds?: string });
}

export function mapBackendStudentRequest(
  request: BackendStudentRequest | BackendRequestDetail,
): StudentRequest {
  return {
    ...requestContentOf(request),
    id: request._id,
    status: request.status,
    createdAt: toIsoDateTime(request.createdAt),
    accessNeeds: request.accessNeeds,
  };
}

export function mapBackendStudentAccompaniment(
  accompaniment: BackendStudentAccompaniment,
): Accompaniment {
  if (accompaniment.view !== "full") {
    throw new Error("La consulta del Estudiante debe devolver la vista completa.");
  }

  return {
    id: accompaniment._id,
    status: accompaniment.status,
    objective: accompaniment.objective,
    accessNeeds: accompaniment.accessNeeds,
    ...withoutMissing({ requestId: accompaniment.requestId }),
  };
}

export function mapBackendProfessionalRequest(
  request:
    | BackendOpenRequest
    | BackendAuthorizedRequest
    | BackendTakenRequest
    | BackendRequestDetail,
  scope: "open" | "authorized" = "authorized",
): ProfessionalRequest {
  const availableActions = getAvailableActions(scope, request.status);
  return {
    ...requestContentOf(request),
    id: request._id,
    studentId: request.studentId,
    status: request.status,
    createdAt: toIsoDateTime(request.createdAt),
    availableActions,
  };
}

function getAvailableActions(
  scope: "open" | "authorized",
  status: RequestState,
): readonly ProfessionalRequestAction[] {
  if (scope === "open") return status === "received" ? ["startReview"] : [];
  switch (status) {
    case "under_review":
      return ["requestInformation", "accept"];
    case "awaiting_information_or_acceptance":
      return ["accept"];
    default:
      return [];
  }
}

export function mapBackendProfessionalRequests(
  responses: BackendProfessionalRequestResponses,
): readonly ProfessionalRequest[] {
  return [
    ...responses.open.map((request) => mapBackendProfessionalRequest(request, "open")),
    ...responses.authorized.map((request) => mapBackendProfessionalRequest(request)),
  ];
}

export function mapCreatedRequestToReceipt(
  request: BackendCreatedRequest,
): StudentRequestSubmissionReceipt {
  return {
    requestId: request._id,
    receivedAt: toIsoDateTime(request.createdAt),
  };
}

// Traduce la acción de la interfaz a la mutación de Convex. Los IDs llegan como string y se convierten a
// `Id<"requests">` con un cast: la app no puede construir IDs de Convex, solo reenviar los recibidos.
export function mapProfessionalActionToContract(
  requestId: string,
  action: ProfessionalRequestAction,
  details?: ProfessionalActionDetails,
): ProfessionalActionMapping {
  if (action === "startReview") {
    // Convex valida el ID en runtime, pero el contrato local lo expone como string.
    return { kind: "takeRequest", args: { requestId: requestId as TakeRequestArgs["requestId"] } };
  }

  if (action === "requestInformation") {
    if (!details?.reason?.trim()) return { kind: "unsupported", reason: "reason_required" };
    return {
      kind: "requestAdditionalInformation",
      args: {
        requestId: requestId as RequestAdditionalInformationArgs["requestId"],
        reason: details.reason.trim(),
      },
    };
  }

  if (!details?.objective?.trim()) return { kind: "unsupported", reason: "objective_required" };
  return {
    kind: "acceptRequest",
    args: {
      requestId: requestId as AcceptRequestArgs["requestId"],
      objective: details.objective.trim(),
    },
  };
}
