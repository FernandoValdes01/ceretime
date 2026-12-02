import { useRef } from "react";
import { useAction, useConvex } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
// Provisorio (TI2-3): importa los tipos generados por ruta relativa hasta que
// el monorepo defina el alias o paquete interno compartido.
import { api } from "../../../../../convex/_generated/api";
import {
  toStoredAccessNeeds,
  UNAUTHORIZED_ERROR_CODE,
  type ApiErrorCode,
} from "../../../../../convex/domain/index.ts";
import { publicErrorOf } from "../../infrastructure/convex/public-error.ts";

/**
 * Envío de la solicitud propia del Estudiante (TI2-149, TI2-190).
 *
 * Usa la forma completa de `createRequest` (TI2-141). El desenlace distingue por código
 * estable: los rechazos de los datos muestran el mensaje público del
 * Backend, la denegación usa el aviso genérico y cualquier otro fallo
 * (incluido un corte de conexión con la acción en vuelo) se trata como
 * recuperable con mensaje propio. Nunca se muestra `error.message` del SDK.
 *
 * Como `createRequest` es una `action`, Convex no la reenvía si la conexión se
 * corta después de salir del cliente: rechaza la promesa aunque la mutación
 * interna ya haya insertado la fila. Para que «Reintentar envío» no duplique
 * la solicitud sin agregar claves ajenas al MER (TI2-165), antes de cada
 * intento nuevo se registran los `_id` propios existentes y, tras un fallo
 * incierto (`failed`), el reintento del mismo envío comprueba primero con
 * `listOwnRequests` y `getRequest` si la solicitud ya quedó guardada.
 */

type CreateRequestArgs = FunctionArgs<typeof api.presentation.requests.createRequest>;
type OwnRequestsPage = FunctionReturnType<typeof api.presentation.requests.listOwnRequests>;
type OwnRequestDetail = FunctionReturnType<typeof api.presentation.requests.getRequest>;

/** Forma completa del envío: la forma anterior (`accessNeeds` como texto) queda fuera. */
export type OwnRequestSubmission = Required<
  Omit<CreateRequestArgs, "accessNeeds" | "otherAccessNeed">
> & {
  accessNeeds: Extract<CreateRequestArgs["accessNeeds"], readonly unknown[]>;
  otherAccessNeed?: string;
};

export type SubmitOwnRequestOutcome =
  | { status: "sent"; requestId: string }
  | { status: "rejected"; message: string }
  | { status: "denied" }
  | { status: "failed" };

export interface OwnRequestSubmitterDeps {
  readonly createRequest: (submission: OwnRequestSubmission) => Promise<{ readonly _id: string }>;
  readonly listOwnRequests: (cursor: string | null) => Promise<OwnRequestsPage>;
  readonly getRequest: (requestId: string) => Promise<OwnRequestDetail>;
}

type ExpectedStoredShape = {
  readonly accessNeeds: string;
  readonly needSummary: string;
  readonly expectedOutcome: string;
  readonly modalityPreference: OwnRequestSubmission["modalityPreference"];
  readonly preferredWeekdays: readonly number[];
  readonly preferredTimeRange?: { readonly from: string; readonly to: string };
  readonly preferredAccessibleInformationChannel: string;
};

type UncertainAttempt = {
  readonly fingerprint: string;
  readonly knownIdsBeforeAttempt: ReadonlySet<string>;
};

const RECONCILIATION_PAGE_SIZE = 50;
const MAX_RECONCILIATION_PAGES = 20;

/**
 * Códigos cuyo mensaje público explica qué corregir en el formulario.
 * `createRequest` no responde `conflict`: su envío no depende de un estado.
 */
const CORRECTABLE_CODES: ReadonlySet<string> = new Set<ApiErrorCode>([
  "request_fields_invalid",
  "access_needs_empty",
  "access_needs_too_long",
]);

/** Traduce el error de `createRequest` al desenlace que muestra el formulario. */
export function toSubmitFailure(
  error: unknown,
): Exclude<SubmitOwnRequestOutcome, { status: "sent" }> {
  const publicError = publicErrorOf(error);
  if (publicError === null) {
    return { status: "failed" };
  }
  if (publicError.code === UNAUTHORIZED_ERROR_CODE) {
    return { status: "denied" };
  }
  if (CORRECTABLE_CODES.has(publicError.code)) {
    return { status: "rejected", message: publicError.message };
  }
  return { status: "failed" };
}

/** Forma normalizada tal como la persiste `toRequestSubmission`; `null` si las necesidades son vacías o exceden el tope. */
function expectedStoredShapeOf(submission: OwnRequestSubmission): ExpectedStoredShape | null {
  const trimmedNeeds = submission.accessNeeds.map(({ id, label }) => ({
    id: id.trim(),
    label: label.trim(),
  }));
  const storedNeeds = toStoredAccessNeeds(trimmedNeeds, submission.otherAccessNeed);
  if (storedNeeds.status === "error") {
    return null;
  }
  const { preferredWeekdays, preferredTimeRange } = submission.generalAvailability;
  return {
    accessNeeds: storedNeeds.data.accessNeeds,
    needSummary: submission.needSummary.trim(),
    expectedOutcome: submission.expectedOutcome.trim(),
    modalityPreference: submission.modalityPreference,
    preferredWeekdays: [...preferredWeekdays],
    ...(preferredTimeRange === undefined ? {} : { preferredTimeRange: { ...preferredTimeRange } }),
    preferredAccessibleInformationChannel: submission.preferredAccessibleInformationChannel.trim(),
  };
}

function sameGeneralAvailability(
  actual: OwnRequestDetail["generalAvailability"],
  expected: ExpectedStoredShape,
): boolean {
  if (actual === undefined) return false;
  if (actual.preferredWeekdays.length !== expected.preferredWeekdays.length) return false;
  for (let index = 0; index < expected.preferredWeekdays.length; index += 1) {
    if (actual.preferredWeekdays[index] !== expected.preferredWeekdays[index]) return false;
  }
  return (
    actual.preferredTimeRange?.from === expected.preferredTimeRange?.from &&
    actual.preferredTimeRange?.to === expected.preferredTimeRange?.to
  );
}

function matchesExpectedShape(detail: OwnRequestDetail, expected: ExpectedStoredShape): boolean {
  return (
    detail.provenanceChannel === "student" &&
    detail.accessNeeds === expected.accessNeeds &&
    detail.needSummary === expected.needSummary &&
    detail.expectedOutcome === expected.expectedOutcome &&
    detail.modalityPreference === expected.modalityPreference &&
    sameGeneralAvailability(detail.generalAvailability, expected) &&
    detail.preferredAccessibleInformationChannel === expected.preferredAccessibleInformationChannel
  );
}

function isUnauthorizedError(error: unknown): boolean {
  return publicErrorOf(error)?.code === UNAUTHORIZED_ERROR_CODE;
}

async function collectOwnRequests(
  listOwnRequests: OwnRequestSubmitterDeps["listOwnRequests"],
): Promise<readonly OwnRequestsPage["page"][number][]> {
  const collected: OwnRequestsPage["page"][number][] = [];
  let cursor: string | null = null;
  for (let pageIndex = 0; pageIndex < MAX_RECONCILIATION_PAGES; pageIndex += 1) {
    const page = await listOwnRequests(cursor);
    collected.push(...page.page);
    if (page.isDone) {
      return collected;
    }
    cursor = page.continueCursor;
  }
  throw new Error("El listado propio superó el tope de páginas de reconciliación.");
}

async function submitWithState(
  deps: OwnRequestSubmitterDeps,
  state: { current: UncertainAttempt | null },
  submission: OwnRequestSubmission,
): Promise<SubmitOwnRequestOutcome> {
  const expectedShape = expectedStoredShapeOf(submission);
  if (expectedShape === null) {
    state.current = null;
    try {
      const created = await deps.createRequest(submission);
      return { status: "sent", requestId: created._id };
    } catch (error) {
      return toSubmitFailure(error);
    }
  }

  const fingerprint = JSON.stringify(expectedShape);
  const previousAttempt = state.current?.fingerprint === fingerprint ? state.current : null;
  let knownIdsBeforeAttempt: ReadonlySet<string> | null = null;

  if (previousAttempt !== null) {
    try {
      const currentRequests = await collectOwnRequests(deps.listOwnRequests);
      for (const item of currentRequests) {
        if (previousAttempt.knownIdsBeforeAttempt.has(item._id)) continue;
        if (item.accessNeeds !== expectedShape.accessNeeds) continue;
        const detail = await deps.getRequest(item._id);
        if (matchesExpectedShape(detail, expectedShape)) {
          state.current = null;
          return { status: "sent", requestId: detail._id };
        }
      }
      knownIdsBeforeAttempt = new Set(currentRequests.map((item) => item._id));
    } catch (error) {
      if (!isUnauthorizedError(error)) {
        // Sin confirmar si el intento previo escribió, no se vuelve a enviar a ciegas.
        return toSubmitFailure(error);
      }
      state.current = null;
    }
  } else {
    state.current = null;
    try {
      const existingRequests = await collectOwnRequests(deps.listOwnRequests);
      knownIdsBeforeAttempt = new Set(existingRequests.map((item) => item._id));
    } catch (error) {
      if (!isUnauthorizedError(error)) {
        return toSubmitFailure(error);
      }
      // Ante `unauthorized` se sigue a `createRequest` para que el Backend audite `denied`.
    }
  }

  try {
    const request = await deps.createRequest(submission);
    state.current = null;
    return { status: "sent", requestId: request._id };
  } catch (error) {
    const failure = toSubmitFailure(error);
    state.current =
      failure.status === "failed" && knownIdsBeforeAttempt !== null
        ? { fingerprint, knownIdsBeforeAttempt }
        : null;
    return failure;
  }
}

/** Crea una función de envío con memoria del último intento incierto para no duplicar al reintentar. */
export function createOwnRequestSubmitter(
  deps: OwnRequestSubmitterDeps,
): (submission: OwnRequestSubmission) => Promise<SubmitOwnRequestOutcome> {
  const state: { current: UncertainAttempt | null } = { current: null };
  return (submission) => submitWithState(deps, state, submission);
}

export function useSubmitOwnRequest(): (
  submission: OwnRequestSubmission,
) => Promise<SubmitOwnRequestOutcome> {
  const convex = useConvex();
  const createRequest = useAction(api.presentation.requests.createRequest);
  const stateRef = useRef<UncertainAttempt | null>(null);
  return (submission) =>
    submitWithState(
      {
        createRequest,
        listOwnRequests: (cursor) =>
          convex.query(api.presentation.requests.listOwnRequests, {
            paginationOpts: { numItems: RECONCILIATION_PAGE_SIZE, cursor },
          }),
        getRequest: (requestId) =>
          convex.query(api.presentation.requests.getRequest, { requestId }),
      },
      stateRef,
      submission,
    );
}
