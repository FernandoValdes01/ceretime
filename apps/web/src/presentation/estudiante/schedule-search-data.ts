import type {
  SlotModalityFilter,
  SlotSearchContext,
  SlotSearchResult,
} from "../../application/agenda/agenda-port.ts";
import { filterSlotsByModality } from "../../application/agenda/slot-modality.ts";
import { getAgendaPort } from "../../composition/agenda.ts";
import { type PagedSlotSearch, usePagedSlotSearch } from "../shared/use-paged-slot-search.ts";

/**
 * Lectura de horarios del Estudiante (TI2-101).
 *
 * El puerto sale del punto de composición (TI4-70); el área lo reexporta para
 * que sus pantallas y pruebas lo tomen de un solo lugar. La búsqueda trae una
 * página y las siguientes solo con «Ver más horarios»; responde `undefined`
 * mientras carga y los fallos técnicos llegan como el estado `error` tipado.
 */
export { getAgendaPort };

/** Aplica el filtro de modalidad a los cupos ya cargados. */
function filterByModality(
  result: SlotSearchResult | undefined,
  modality: SlotModalityFilter,
): SlotSearchResult | undefined {
  if (result?.status !== "ok" || modality === "all") {
    return result;
  }
  const slots = filterSlotsByModality(result.slots, modality);
  // Con páginas pendientes, un vacío todavía puede llenarse con «Ver más horarios».
  if (slots.length === 0 && result.nextCursor === undefined) {
    return { status: "empty" };
  }
  return { ...result, slots };
}

export function useSlotSearch(
  modality: SlotModalityFilter,
  attempt: number,
  context?: SlotSearchContext,
): PagedSlotSearch {
  // Se carga una vez por intento: cambiar la modalidad filtra lo ya leído sin
  // repetir la búsqueda, y reintentar vuelve a la primera página.
  const search = usePagedSlotSearch(
    context?.accompanimentId,
    context?.professionalIds.join(","),
    attempt,
  );
  return { ...search, result: filterByModality(search.result, modality) };
}
