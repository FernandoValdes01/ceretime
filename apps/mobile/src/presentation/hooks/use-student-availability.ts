import { useCallback, useState } from "react";

import type {
  AvailableSlot,
  SlotSearchResult,
  StudentAvailabilityPort,
} from "../../application/student-availability-port";
import { civilDate } from "../estudiante/student-availability-formatters";
import { useAsyncResource } from "./use-async-resource";

const PAGE_SIZE = 20;
const RANGE_DAYS = 14;

type NoCompatibleSlot = Extract<SlotSearchResult, { status: "no_compatible_slot" }>;

export type StudentAvailabilityState =
  | { readonly status: "loading"; readonly reload: () => void }
  | { readonly status: "error"; readonly error: unknown; readonly reload: () => void }
  | {
      readonly status: "no_compatible_slot";
      readonly coordination: NoCompatibleSlot;
      readonly reload: () => void;
    }
  | {
      readonly status: "available";
      readonly slots: readonly AvailableSlot[];
      readonly hasMore: boolean;
      readonly loadingMore: boolean;
      readonly loadMoreError: unknown | null;
      readonly loadMore: () => Promise<void>;
      readonly reload: () => void;
    };

// Páginas posteriores a la primera. `base` ata cada continuación a la primera página que la originó:
// al recargar, las páginas antiguas dejan de aplicarse solas.
interface MorePages {
  readonly base: SlotSearchResult;
  readonly items: readonly AvailableSlot[];
  readonly nextCursor: string | null;
  readonly loading: boolean;
  readonly error: unknown | null;
}

/** Horarios de un acompañamiento en las próximas dos semanas, tal como los calcula el servidor. */
export function useStudentAvailability(
  port: StudentAvailabilityPort,
  accompanimentId: string,
  professionalId?: string,
): StudentAvailabilityState {
  const [range] = useState(() => {
    const now = Date.now();
    return { from: civilDate(now), to: civilDate(now, RANGE_DAYS - 1) };
  });
  const read = useCallback(
    () =>
      port.searchSlots({
        accompanimentId,
        ...(professionalId ? { professionalId } : {}),
        ...range,
        limit: PAGE_SIZE,
      }),
    [port, accompanimentId, professionalId, range],
  );
  const first = useAsyncResource(read);
  const [more, setMore] = useState<MorePages | null>(null);

  const loadMore = useCallback(async () => {
    if (first.status !== "success" || first.data.status !== "available") return;
    const base = first.data;
    const current: MorePages =
      more?.base === base
        ? more
        : { base, items: [], nextCursor: base.nextCursor, loading: false, error: null };
    if (current.loading || current.nextCursor === null) return;
    setMore({ ...current, loading: true, error: null });
    try {
      const page = await port.searchSlots({
        accompanimentId,
        ...(professionalId ? { professionalId } : {}),
        ...range,
        limit: PAGE_SIZE,
        cursor: current.nextCursor,
      });
      setMore({
        base,
        items: page.status === "available" ? [...current.items, ...page.items] : current.items,
        nextCursor: page.status === "available" ? page.nextCursor : null,
        loading: false,
        error: null,
      });
    } catch (error) {
      setMore({ ...current, loading: false, error });
    }
  }, [first.status, first.data, more, port, accompanimentId, professionalId, range]);

  if (first.status !== "success") {
    return first.status === "error"
      ? { status: "error", error: first.error, reload: first.reload }
      : { status: "loading", reload: first.reload };
  }
  if (first.data.status === "no_compatible_slot") {
    return { status: "no_compatible_slot", coordination: first.data, reload: first.reload };
  }
  const extra = more?.base === first.data ? more : null;
  return {
    status: "available",
    slots: [...first.data.items, ...(extra?.items ?? [])],
    hasMore: (extra ? extra.nextCursor : first.data.nextCursor) !== null,
    loadingMore: extra?.loading ?? false,
    loadMoreError: extra?.error ?? null,
    loadMore,
    reload: first.reload,
  };
}
