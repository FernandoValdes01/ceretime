import { useCallback } from "react";

import type { InternAccompaniment } from "../../domain/intern-accompaniment-models";
import { isAccompanimentAccessDeniedError } from "../../domain/accompaniment-access-denied-error";
import type { InternAccompanimentReader } from "../../application/intern-accompaniment-port";

import { useInternAccessRevalidation } from "../practicante/use-intern-access-revalidation";
import { useAsyncResource } from "./use-async-resource";
import { isMobileAccessDenied } from "../../application/access-denied";
import { toMobileOperationError } from "../to-mobile-operation-error";

const retainOnRefreshError = (error: unknown) =>
  !isMobileAccessDenied(error) && !isAccompanimentAccessDeniedError(error);

export type InternAccompanimentLoadStatus = "loading" | "success" | "error" | "access-denied";

export interface InternAccompanimentState {
  readonly status: InternAccompanimentLoadStatus;
  readonly data: InternAccompaniment | null;
  readonly error: unknown | null;
  readonly reload: () => void;
}

export function useInternAccompaniment(
  reader: InternAccompanimentReader,
  internId: string | null,
  accompanimentId: string | null,
): InternAccompanimentState {
  const read = useCallback(
    () =>
      internId && accompanimentId
        ? reader.readAssignedAccompaniment(internId, accompanimentId)
        : Promise.reject(new Error("Identificador ausente")),
    [reader, internId, accompanimentId],
  );
  const resource = useAsyncResource(
    read,
    Boolean(internId && accompanimentId),
    retainOnRefreshError,
  );
  useInternAccessRevalidation(
    Boolean(reader.checksRemoteAccess) && Boolean(internId && accompanimentId),
    resource.status === "success",
    resource.refresh,
  );
  const denied =
    !(internId && accompanimentId) ||
    (resource.status === "error" &&
      (isAccompanimentAccessDeniedError(resource.error) || isMobileAccessDenied(resource.error)));
  return {
    status: denied ? "access-denied" : resource.status,
    data: denied ? null : resource.data,
    error:
      resource.status === "error"
        ? toMobileOperationError(
            resource.error,
            "No pudimos cargar el acompañamiento. Intenta nuevamente.",
          )
        : null,
    reload: resource.reload,
  };
}
