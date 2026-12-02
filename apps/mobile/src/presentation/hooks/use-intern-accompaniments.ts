import { useCallback } from "react";

import { isMobileAccessDenied } from "../../application/access-denied";

import type { InternAccompaniment } from "../../domain/intern-accompaniment-models";
import type { InternAccompanimentReader } from "../../application/intern-accompaniment-port";

import { useInternAccessRevalidation } from "../practicante/use-intern-access-revalidation";
import { useAsyncResource } from "./use-async-resource";
import { toMobileOperationError } from "../to-mobile-operation-error";

const retainOnRefreshError = (error: unknown) => !isMobileAccessDenied(error);

export type InternAccompanimentsLoadStatus =
  | "loading"
  | "success"
  | "empty"
  | "error"
  | "access-denied";

export interface InternAccompanimentsState {
  readonly status: InternAccompanimentsLoadStatus;
  readonly data: readonly InternAccompaniment[];
  readonly error: unknown | null;
  readonly reload: () => void;
}

export function useInternAccompaniments(
  reader: InternAccompanimentReader,
  internId: string | null,
): InternAccompanimentsState {
  const read = useCallback(
    () => (internId ? reader.readAssignedAccompaniments(internId) : Promise.resolve([])),
    [reader, internId],
  );
  const resource = useAsyncResource(read, Boolean(internId), retainOnRefreshError);
  useInternAccessRevalidation(
    Boolean(reader.checksRemoteAccess) && Boolean(internId),
    resource.status === "success",
    resource.refresh,
  );
  const data = resource.data ?? [];
  const status =
    resource.status === "error" && isMobileAccessDenied(resource.error)
      ? "access-denied"
      : resource.status;
  return {
    status: !internId || (resource.status === "success" && data.length === 0) ? "empty" : status,
    data,
    error:
      resource.status === "error"
        ? toMobileOperationError(
            resource.error,
            "No pudimos cargar tus acompañamientos asignados. Intenta nuevamente.",
          )
        : null,
    reload: resource.reload,
  };
}
