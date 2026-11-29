import type { AgendaSlot, SlotModalityFilter } from "./agenda-port.ts";

/**
 * Filtro de modalidad de los cupos (TI4-70): un solo responsable para los
 * adaptadores y la búsqueda del Estudiante, que filtra lo ya leído sin repetir
 * la consulta al cambiar de modalidad.
 */
export function filterSlotsByModality<Slot extends Pick<AgendaSlot, "modality">>(
  slots: ReadonlyArray<Slot>,
  modality: SlotModalityFilter,
): ReadonlyArray<Slot> {
  return modality === "all" ? slots : slots.filter((slot) => slot.modality === modality);
}
