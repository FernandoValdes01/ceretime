import type { AgendaSlot, SlotSearchResult } from "../../application/agenda/agenda-port.ts";
import { ErrorState, LoadingState } from "../shared/view-states.tsx";
import { LoadMoreSlots } from "../shared/load-more-slots.tsx";
import type { PagedSlotSearch } from "../shared/use-paged-slot-search.ts";
import { SECONDARY_BUTTON_CLASS } from "../estudiante/student-page-classes.ts";
import { availabilityModalityLabel } from "./professional-availability-labels.ts";
import { formatAppointmentDate, formatAppointmentTimeRange } from "./gestion-labels.ts";
import {
  GESTION_FIELD_CLASS,
  GESTION_FIELD_ERROR_CLASS,
  GESTION_LABEL,
} from "./gestion-form-classes.ts";

/**
 * Selección de un cupo del profesional para reagendar o coordinar una
 * atención (TI2-164).
 *
 * Presenta los estados de la búsqueda (carga, error, sin cupos y falta de
 * disponibilidad) y, con cupos, una lista desplegable con fecha, horario,
 * modalidad y sala, más «Ver más horarios» mientras queden páginas (TI4-70).
 * No decide compatibilidad: los cupos ya vienen filtrados por el Backend, que
 * vuelve a revalidarlos al confirmar. Con `isPreferred`, separa en dos grupos
 * los cupos que coinciden con la disponibilidad del estudiante y los demás,
 * sin ocultar ninguno.
 */
export function SlotSelectField({
  id,
  label,
  search,
  more,
  value,
  onChange,
  onRetry,
  disabled,
  error,
  isPreferred,
}: {
  id: string;
  label: string;
  search: SlotSearchResult | undefined;
  /** Páginas de la búsqueda: pide la siguiente. */
  more: PagedSlotSearch;
  value: string;
  onChange: (slotId: string) => void;
  onRetry: () => void;
  disabled: boolean;
  /** Mensaje si se intentó confirmar sin elegir un cupo. */
  error: string | null;
  /** Si el cupo coincide con la disponibilidad del estudiante: los que coinciden van primero. */
  isPreferred?: (slot: AgendaSlot) => boolean;
}) {
  if (search === undefined) {
    return <LoadingState label="Cargando los horarios disponibles…" />;
  }
  if (search.status === "error") {
    return (
      <ErrorState
        message={search.message}
        retryLabel="Reintentar cargar los horarios"
        onRetry={onRetry}
      />
    );
  }
  if (search.status === "denied") {
    return <p className="m-0">No tienes acceso a los horarios de este acompañamiento.</p>;
  }
  if (search.status !== "ok") {
    return (
      <p className="m-0">
        No hay horarios disponibles en tu agenda publicada para este acompañamiento. Publica
        disponibilidad o coordina por el canal oficial.
      </p>
    );
  }

  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className={GESTION_LABEL}>
        {label}
      </label>
      <select
        id={id}
        className={error === null ? GESTION_FIELD_CLASS : GESTION_FIELD_ERROR_CLASS}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error !== null}
        aria-describedby={error === null ? undefined : errorId}
        disabled={disabled}
      >
        <option value="">Elige un horario</option>
        {isPreferred === undefined ? (
          <SlotOptions slots={search.slots} />
        ) : (
          <PreferredSlotGroups slots={search.slots} isPreferred={isPreferred} />
        )}
      </select>
      {error === null ? null : (
        <p id={errorId} role="alert" className="student-portal__error">
          {error}
        </p>
      )}
      <LoadMoreSlots
        search={more}
        buttonClassName={`${SECONDARY_BUTTON_CLASS} w-fit`}
        errorClassName="student-portal__error"
      />
    </div>
  );
}

function SlotOptions({ slots }: { slots: ReadonlyArray<AgendaSlot> }) {
  return slots.map((slot) => (
    <option key={slot.id} value={slot.id}>
      {slotOptionLabel(slot)}
    </option>
  ));
}

/** Grupos con los cupos que coinciden con el estudiante primero; un grupo vacío no se muestra. */
function PreferredSlotGroups({
  slots,
  isPreferred,
}: {
  slots: ReadonlyArray<AgendaSlot>;
  isPreferred: (slot: AgendaSlot) => boolean;
}) {
  const preferred = slots.filter(isPreferred);
  const others = slots.filter((slot) => !isPreferred(slot));
  return (
    <>
      {preferred.length === 0 ? null : (
        <optgroup label="Coinciden con la disponibilidad del estudiante">
          <SlotOptions slots={preferred} />
        </optgroup>
      )}
      {others.length === 0 ? null : (
        <optgroup label="Fuera de la disponibilidad del estudiante">
          <SlotOptions slots={others} />
        </optgroup>
      )}
    </>
  );
}

/** Texto de un cupo en la lista: fecha, horario, modalidad y sala. */
function slotOptionLabel(slot: AgendaSlot): string {
  const parts = [
    formatAppointmentDate(slot.startAt),
    formatAppointmentTimeRange(slot.startAt, slot.endAt),
    availabilityModalityLabel(slot.modality),
  ];
  if (slot.spaceLabel !== undefined) {
    parts.push(slot.spaceLabel);
  }
  return parts.join(" · ");
}
