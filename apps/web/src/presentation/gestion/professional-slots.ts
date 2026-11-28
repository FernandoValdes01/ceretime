import type {
  AgendaSlot,
  ReserveSlotResult,
  SlotSearchResult,
} from "../../application/agenda/agenda-port.ts";
import { ACCESS_DENIED_MESSAGE } from "../shared/view-states.tsx";

/**
 * Cupos elegidos al reagendar o coordinar una atención (TI2-164).
 *
 * Reagendar y coordinar una atención nueva comparten los desenlaces de la
 * reserva; sus mensajes viven acá para no repetirlos en cada sección.
 */

/** Cupo elegido dentro de la búsqueda cargada. */
export function selectedSlotOf(
  search: SlotSearchResult | undefined,
  slotId: string,
): AgendaSlot | undefined {
  return search?.status === "ok" ? search.slots.find((slot) => slot.id === slotId) : undefined;
}

/** Mensaje de un comando con cupo que no se confirmó. */
export function slotCommandFailureMessage(
  outcome: Exclude<ReserveSlotResult, { status: "confirmed" }>,
): string {
  switch (outcome.status) {
    case "conflict":
      return "Ese horario se cruza con otra atención o acaba de ocuparse. Elige otro.";
    case "no_availability":
      return "Ese horario ya no está disponible para todos los participantes. Elige otro.";
    case "denied":
      return ACCESS_DENIED_MESSAGE;
    case "error":
      return outcome.error.message;
  }
}
