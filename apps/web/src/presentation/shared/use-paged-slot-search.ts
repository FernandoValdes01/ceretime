import { useCallback, useEffect, useState } from "react";
import type { SlotSearchFilter, SlotSearchResult } from "../../application/agenda/agenda-port.ts";
import { getAgendaPort } from "../../composition/agenda.ts";

const SEARCH_FALLBACK = "No pudimos cargar los horarios. Inténtalo de nuevo.";
const MORE_FALLBACK = "No pudimos cargar más horarios. Inténtalo de nuevo.";

/**
 * Búsqueda de cupos por páginas (TI4-70). La primera página se pide al montar
 * y las siguientes solo con `loadMore`: el servidor comprueba la ocupación
 * hasta llenar cada página, así que pedirlas todas de una vez repite ese
 * trabajo sin que nadie las haya pedido.
 */
export type PagedSlotSearch = {
  /** `undefined` mientras carga la primera página; luego, los cupos reunidos. */
  readonly result: SlotSearchResult | undefined;
  readonly canLoadMore: boolean;
  readonly loadingMore: boolean;
  /** Fallo de la página siguiente; los cupos ya mostrados se conservan. */
  readonly moreError: string | null;
  readonly loadMore: () => void;
};

type Entry = {
  readonly key: string;
  readonly result: SlotSearchResult;
  readonly loadingMore: boolean;
  readonly moreError: string | null;
};

/** Agrega una página posterior a los cupos ya reunidos. */
function appendPage(current: SlotSearchResult, page: SlotSearchResult): SlotSearchResult {
  if (current.status !== "ok") {
    return current;
  }
  if (page.status !== "ok") {
    // Sin cupos en la página siguiente: no quedan más.
    return { status: "ok", slots: current.slots };
  }
  const slots = [...current.slots, ...page.slots];
  return page.nextCursor === undefined
    ? { status: "ok", slots }
    : { status: "ok", slots, nextCursor: page.nextCursor };
}

function filterOf(
  accompanimentId: string | undefined,
  professionalIds: string | undefined,
): SlotSearchFilter {
  return {
    modality: "all",
    ...(accompanimentId === undefined || professionalIds === undefined
      ? {}
      : { context: { accompanimentId, professionalIds: professionalIds.split(",") } }),
  };
}

/**
 * `professionalIds` llega unido por comas para que la búsqueda no se repita
 * cuando el arreglo cambia de identidad con los mismos valores. Con
 * `enabled` en falso no se busca y el resultado queda en carga.
 */
export function usePagedSlotSearch(
  accompanimentId: string | undefined,
  professionalIds: string | undefined,
  attempt: number,
  enabled = true,
): PagedSlotSearch {
  const key = `${accompanimentId ?? ""}:${professionalIds ?? ""}:${attempt}`;
  const [entry, setEntry] = useState<Entry | null>(null);
  const current = entry?.key === key ? entry : null;

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let cancelled = false;
    const apply = (result: SlotSearchResult) => {
      if (!cancelled) {
        setEntry({ key, result, loadingMore: false, moreError: null });
      }
    };
    getAgendaPort()
      .searchSlots(filterOf(accompanimentId, professionalIds))
      .then(apply, () => apply({ status: "error", message: SEARCH_FALLBACK }));
    return () => {
      cancelled = true;
    };
  }, [accompanimentId, professionalIds, key, enabled]);

  const cursor =
    current?.result.status === "ok" && !current.loadingMore ? current.result.nextCursor : undefined;

  const loadMore = useCallback(() => {
    if (cursor === undefined) {
      return;
    }
    const update = (change: (previous: Entry) => Entry) =>
      setEntry((previous) => (previous?.key === key ? change(previous) : previous));
    update((previous) => ({ ...previous, loadingMore: true, moreError: null }));
    getAgendaPort()
      .searchSlots(filterOf(accompanimentId, professionalIds), cursor)
      .then(
        (page) =>
          update((previous) =>
            page.status === "error" || page.status === "denied"
              ? {
                  ...previous,
                  loadingMore: false,
                  moreError: page.status === "error" ? page.message : MORE_FALLBACK,
                }
              : { ...previous, result: appendPage(previous.result, page), loadingMore: false },
          ),
        () => update((previous) => ({ ...previous, loadingMore: false, moreError: MORE_FALLBACK })),
      );
  }, [accompanimentId, professionalIds, key, cursor]);

  return {
    result: current?.result,
    canLoadMore: current?.result.status === "ok" && current.result.nextCursor !== undefined,
    loadingMore: current?.loadingMore ?? false,
    moreError: current?.moreError ?? null,
    loadMore,
  };
}
