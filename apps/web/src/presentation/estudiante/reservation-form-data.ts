import { useEffect, useState } from "react";
import type {
  AgendaPort,
  AgendaSlot,
  SlotSearchContext,
} from "../../application/agenda/agenda-port.ts";
import { getAgendaPort } from "./schedule-search-data.ts";

/**
 * Lectura del cupo a confirmar (TI2-102).
 *
 * Reutiliza la búsqueda del puerto y elige por id: sin segundo almacén ni
 * nueva capacidad. Como no hay lectura de un cupo por id, recorre las páginas
 * solo hasta encontrarlo (TI4-70); si se acaban, el cupo ya no está. Distingue
 * carga, listo, ausente y fallo de lectura: un fallo técnico no se presenta
 * como cupo inexistente y permite reintentar conservando el slotId de la URL.
 */
export type ReservationSlotState =
  | { status: "loading" }
  | { status: "ready"; slot: AgendaSlot }
  | { status: "missing" }
  | { status: "read-error" };

type Lookup = { status: "found"; slot: AgendaSlot } | { status: "missing" } | { status: "failed" };

/** Pide páginas hasta encontrar `slotId` o quedarse sin cursor. */
async function findSlot(
  port: AgendaPort,
  context: SlotSearchContext,
  slotId: string,
): Promise<Lookup> {
  let cursor: string | undefined;
  for (;;) {
    const page = await port.searchSlots({ modality: "all", context }, cursor);
    if (page.status === "error") {
      return { status: "failed" };
    }
    if (page.status !== "ok") {
      return { status: "missing" };
    }
    const slot = page.slots.find((item) => item.id === slotId);
    if (slot !== undefined) {
      return { status: "found", slot };
    }
    // Un cursor repetido no avanzaría: se trata como fin de la búsqueda.
    if (page.nextCursor === undefined || page.nextCursor === cursor) {
      return { status: "missing" };
    }
    cursor = page.nextCursor;
  }
}

export function useReservationSlot(
  slotId: string | undefined,
  context: SlotSearchContext,
): {
  state: ReservationSlotState;
  retry: () => void;
} {
  const [attempt, setAttempt] = useState(0);
  const { accompanimentId, professionalIds } = context;
  const key = `${slotId ?? ""}:${attempt}`;
  // El resultado recuerda su búsqueda: al reintentar o cambiar de cupo se
  // deriva `loading` en el render, sin leer el desenlace anterior.
  const [entry, setEntry] = useState<{ key: string; lookup: Lookup } | null>(null);

  useEffect(() => {
    if (slotId === undefined) {
      return;
    }
    let cancelled = false;
    const apply = (lookup: Lookup) => {
      if (!cancelled) {
        setEntry({ key, lookup });
      }
    };
    findSlot(getAgendaPort(), { accompanimentId, professionalIds }, slotId).then(apply, () =>
      apply({ status: "failed" }),
    );
    return () => {
      cancelled = true;
    };
  }, [key, slotId, accompanimentId, professionalIds]);

  function retry() {
    setAttempt((count) => count + 1);
  }

  if (slotId === undefined) {
    return { state: { status: "missing" }, retry };
  }
  const lookup = entry?.key === key ? entry.lookup : undefined;
  if (lookup === undefined) {
    return { state: { status: "loading" }, retry };
  }
  if (lookup.status === "failed") {
    return { state: { status: "read-error" }, retry };
  }
  if (lookup.status === "missing") {
    return { state: { status: "missing" }, retry };
  }
  return { state: { status: "ready", slot: lookup.slot }, retry };
}
