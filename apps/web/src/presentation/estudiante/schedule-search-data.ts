import { useEffect, useState } from "react";
import {
  type SlotSearchContext,
  type SlotModalityFilter,
  type SlotSearchResult,
} from "../../application/agenda/agenda-port.ts";
import { filterSlotsByModality } from "../../application/agenda/slot-modality.ts";
import { getAgendaPort } from "../../composition/agenda.ts";

/**
 * Lectura de horarios del Estudiante (TI2-101).
 *
 * El puerto sale del punto de composición (TI4-70); el área lo reexporta para
 * que sus pantallas y pruebas lo tomen de un solo lugar. Cada búsqueda
 * responde `undefined` mientras carga; los fallos técnicos del adaptador se
 * traducen al estado `error` tipado (la UI nunca muestra excepciones en crudo).
 */
export { getAgendaPort };

/** Aplica el filtro de modalidad a una búsqueda ya cargada. */
function filterByModality(
  result: SlotSearchResult | undefined,
  modality: SlotModalityFilter,
): SlotSearchResult | undefined {
  if (result?.status !== "ok" || modality === "all") {
    return result;
  }
  const slots = filterSlotsByModality(result.slots, modality);
  // Con la lista parcial, un vacío todavía puede llenarse con las páginas que faltan.
  if (slots.length === 0 && result.loadingMore !== true) {
    return { status: "empty" };
  }
  return { ...result, slots };
}

export function useSlotSearch(
  modality: SlotModalityFilter,
  attempt: number,
  context?: SlotSearchContext,
) {
  // Se carga una sola vez por intento: cambiar la modalidad filtra lo ya leído
  // sin repetir la búsqueda. El resultado guardado recuerda su intento: al
  // reintentar se deriva `loading` en el render, sin conservar los cupos previos.
  const [entry, setEntry] = useState<{ attempt: number; result?: SlotSearchResult }>({ attempt });
  const result = entry.attempt === attempt ? entry.result : undefined;

  const accompanimentId = context?.accompanimentId;
  const professionalIds = context?.professionalIds;

  useEffect(() => {
    let cancelled = false;
    getAgendaPort()
      .searchSlots(
        {
          modality: "all",
          ...(accompanimentId === undefined || professionalIds === undefined
            ? {}
            : { context: { accompanimentId, professionalIds } }),
        },
        // La primera página se muestra apenas llega (TI4-70).
        (partial) => {
          if (!cancelled) {
            setEntry({ attempt, result: partial });
          }
        },
      )
      .then(
        (next) => {
          if (!cancelled) {
            setEntry({ attempt, result: next });
          }
        },
        () => {
          if (!cancelled) {
            setEntry({
              attempt,
              result: {
                status: "error",
                message: "No pudimos cargar los horarios. Inténtalo de nuevo.",
              },
            });
          }
        },
      );
    return () => {
      cancelled = true;
    };
  }, [attempt, accompanimentId, professionalIds]);

  return filterByModality(result, modality);
}
