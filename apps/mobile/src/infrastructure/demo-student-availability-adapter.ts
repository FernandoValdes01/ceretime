import type {
  AvailableSlot,
  SlotSearchResult,
  StudentAvailabilityPort,
} from "../application/student-availability-port";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const demoSpace = {
  campus: "Campus San Juan Pablo II",
  building: "Edificio de Servicios Estudiantiles",
  floor: "2",
  room: "204",
  accessConditions: "Ascensor y rampa de acceso.",
  arrivalInstructions: "Pregunta por CERETI en recepción.",
};

// Cupos de demostración desde mañana, tres por día, con la misma forma que responde el servidor.
function demoSlots(now: number): readonly AvailableSlot[] {
  const firstDay = Math.floor(now / DAY_MS) * DAY_MS + DAY_MS;
  return [0, 1, 2, 3].flatMap((day) => {
    const start = firstDay + day * DAY_MS + 13 * HOUR_MS;
    return [
      {
        id: `slot-${day}-1`,
        startAt: start,
        endAt: start + HOUR_MS,
        modality: "inPerson" as const,
        space: demoSpace,
      },
      {
        id: `slot-${day}-2`,
        startAt: start + HOUR_MS,
        endAt: start + 2 * HOUR_MS,
        modality: "inPerson" as const,
        space: demoSpace,
      },
      {
        id: `slot-${day}-3`,
        startAt: start + 4 * HOUR_MS,
        endAt: start + 5 * HOUR_MS,
        modality: "online" as const,
      },
    ];
  });
}

/** Horarios de demostración, paginados por posición; el cursor es el índice del siguiente cupo. */
export function createDemoStudentAvailabilityAdapter(
  now: () => number = Date.now,
): StudentAvailabilityPort {
  return {
    async searchSlots({ limit, cursor }): Promise<SlotSearchResult> {
      const slots = demoSlots(now());
      const start = cursor ? Number(cursor) : 0;
      const items = slots.slice(start, start + limit);
      const end = start + items.length;
      return {
        status: "available",
        items,
        hasMore: end < slots.length,
        nextCursor: end < slots.length ? String(end) : null,
      };
    },
  };
}
