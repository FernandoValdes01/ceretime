import type { PagedSlotSearch } from "./use-paged-slot-search.ts";

/**
 * «Ver más horarios» bajo una lista de cupos (TI4-70). El fallo de la página
 * siguiente se muestra junto al botón, que vuelve a pedirla; los cupos ya
 * cargados no se tocan. Cada área entrega sus clases de botón y de error.
 */
export function LoadMoreSlots({
  search,
  buttonClassName,
  errorClassName,
}: {
  search: PagedSlotSearch;
  buttonClassName: string;
  errorClassName: string;
}) {
  if (!search.canLoadMore) {
    return null;
  }
  return (
    <div className="mt-4 flex flex-col items-start gap-2">
      {search.moreError === null ? null : (
        <p role="alert" className={errorClassName}>
          {search.moreError}
        </p>
      )}
      <button
        type="button"
        className={buttonClassName}
        disabled={search.loadingMore}
        aria-busy={search.loadingMore}
        onClick={search.loadMore}
      >
        {search.loadingMore ? "Cargando…" : "Ver más horarios"}
      </button>
      {search.loadingMore ? (
        <span role="status" aria-live="polite" className="sr-only">
          Cargando más horarios…
        </span>
      ) : null}
    </div>
  );
}
