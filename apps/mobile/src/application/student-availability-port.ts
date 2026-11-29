// Puerto con que el Estudiante consulta los horarios que calcula el backend. La app no aplica reglas
// de disponibilidad: muestra los cupos o la coordinación por canal oficial que el servidor responde.
import type {
  NoCompatibleSlotReason,
  OfficialChannel,
} from "../../../../convex/domain/availability/official_channel";
import type { SpaceFields } from "../../../../convex/domain/spaces/space";
import type { ModalityPreference } from "../domain/request-models";

/** Rango civil inclusivo (`YYYY-MM-DD`) y página; el cursor es opaco y lo entrega el servidor. */
export interface SlotSearch {
  readonly accompanimentId: string;
  readonly from: string;
  readonly to: string;
  readonly limit: number;
  readonly cursor?: string;
}

/** Cupo libre y compatible. Los cupos presenciales traen la ubicación y el acceso de su sala. */
export interface AvailableSlot {
  readonly id: string;
  readonly startAt: number;
  readonly endAt: number;
  readonly modality: ModalityPreference;
  readonly space?: SpaceFields;
}

export type SlotSearchResult =
  | {
      readonly status: "available";
      readonly items: readonly AvailableSlot[];
      readonly hasMore: boolean;
      readonly nextCursor: string | null;
    }
  | {
      readonly status: "no_compatible_slot";
      readonly reason: NoCompatibleSlotReason;
      readonly explanation: string;
      readonly referenceCode: string;
      readonly channels: readonly OfficialChannel[];
    };

export interface StudentAvailabilityPort {
  searchSlots(search: SlotSearch): Promise<SlotSearchResult>;
}
