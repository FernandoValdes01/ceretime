import { useEffect, useRef, useState } from "react";
import { Link, getRouteApi } from "@tanstack/react-router";
import {
  formatSlotTimeRange,
  groupSlotsByWeek,
  modalityFilterOptions,
  modalityLabel,
} from "./agenda-labels.ts";
import { OfficialChannelsPanel } from "./official-channels.tsx";
import { useSlotSearch } from "./schedule-search-data.ts";
import { BookingContextGate } from "./student-booking-context.tsx";
import {
  type AgendaSlot,
  type SlotSearchContext,
  type SlotModalityFilter,
  type SlotSearchResult,
} from "../../application/agenda/agenda-port.ts";
import { StudentPanelErrorBoundary } from "../routes/student-portal.tsx";
import { LoadMoreSlots } from "../shared/load-more-slots.tsx";
import type { PagedSlotSearch } from "../shared/use-paged-slot-search.ts";
import { SECONDARY_BUTTON_CLASS } from "./student-page-classes.ts";
import "../routes/student-portal.css";

/**
 * Búsqueda de horarios del Estudiante (TI2-101).
 *
 * Lee la API real (TI2-123) por el puerto de agenda:
 * filtros por modalidad, estados tipados de carga/vacío/sin-cupo/error y cupos
 * por semana, cada uno con enlace directo a la confirmación de TI2-102. Sin
 * reglas de compatibilidad ni autorización en el cliente.
 *
 * TI2-163: sin horario compatible muestra la explicación, el código de
 * referencia y los canales oficiales que entrega el Backend. La misma búsqueda
 * sirve para reagendar (`rescheduleAppointmentId`): no hay otra búsqueda ni
 * otro formulario. La modalidad vive en la URL para conservarla al volver
 * desde un conflicto.
 */
const horariosRouteApi = getRouteApi("/estudiante/horarios");

/** Lo que la búsqueda reenvía a la confirmación para no perderlo. */
type CarriedSearch = {
  readonly modality: SlotModalityFilter;
  readonly rescheduleAppointmentId: string | undefined;
};

export function ScheduleSearchPage() {
  const { accompanimentId, rescheduleAppointmentId } = horariosRouteApi.useSearch();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section aria-labelledby="schedule-search-title">
      <h1 id="schedule-search-title" ref={headingRef} tabIndex={-1}>
        {rescheduleAppointmentId === undefined ? "Buscar horarios" : "Elegir un nuevo horario"}
      </h1>
      {rescheduleAppointmentId === undefined ? null : (
        <p>
          Tu atención mantiene su horario actual hasta que confirmes el cambio.{" "}
          <Link
            to="/estudiante/atenciones/$appointmentId"
            params={{ appointmentId: rescheduleAppointmentId }}
          >
            Volver a la atención
          </Link>
        </p>
      )}
      <StudentPanelErrorBoundary subject="la búsqueda de horarios" level="section">
        <BookingContextGate requestedAccompanimentId={accompanimentId}>
          {(context) => <ScheduleSearchBody context={context} />}
        </BookingContextGate>
      </StudentPanelErrorBoundary>
    </section>
  );
}

function ScheduleSearchBody({ context }: { context: SlotSearchContext }) {
  const search = horariosRouteApi.useSearch();
  const navigate = horariosRouteApi.useNavigate();
  const modality = search.modality ?? "all";
  const carried: CarriedSearch = {
    modality,
    rescheduleAppointmentId: search.rescheduleAppointmentId,
  };
  const [attempt, setAttempt] = useState(0);
  const slotSearch = useSlotSearch(modality, attempt, context);

  function setModality(next: SlotModalityFilter) {
    // Reemplaza la entrada del historial: cambiar el filtro no es una página nueva.
    void navigate({
      search: (previous) => ({ ...previous, modality: next === "all" ? undefined : next }),
      replace: true,
    });
  }

  return (
    <>
      {/* El filtro se separa de los resultados y alinea su leyenda con las opciones (DESIGN.md). */}
      <fieldset className="m-0 mb-6 border-0 p-0 text-left">
        <legend className="mb-2 p-0 font-semibold">Modalidad</legend>
        <div className="flex flex-wrap gap-2">
          {modalityFilterOptions().map((option) => (
            <label
              key={option.value}
              className="student-portal__chip student-portal__chip--control"
            >
              <input
                type="radio"
                name="modalidad"
                value={option.value}
                checked={modality === option.value}
                onChange={() => setModality(option.value)}
              />{" "}
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>
      <SlotSearchContent
        accompanimentId={context.accompanimentId}
        carried={carried}
        search={slotSearch}
        onRetry={() => setAttempt((count) => count + 1)}
      />
    </>
  );
}

function SlotSearchContent({
  accompanimentId,
  carried,
  search,
  onRetry,
}: {
  accompanimentId: string;
  carried: CarriedSearch;
  search: PagedSlotSearch;
  onRetry: () => void;
}) {
  return (
    <>
      <span role="status" aria-live="polite" className="sr-only">
        {searchAnnouncement(search.result)}
      </span>
      <SlotSearchResult
        accompanimentId={accompanimentId}
        carried={carried}
        search={search}
        onRetry={onRetry}
      />
    </>
  );
}

/**
 * Anuncia el desenlace de cada búsqueda sin duplicar el texto visible: el foco
 * sigue en el filtro, así que el cambio solo llega por esta región viva.
 */
function searchAnnouncement(result: SlotSearchResult | undefined): string {
  if (result === undefined) {
    return "Buscando horarios disponibles.";
  }
  if (result.status === "error") {
    return "Error al cargar los horarios.";
  }
  if (result.status === "empty") {
    return "Sin resultados para la modalidad elegida.";
  }
  if (result.status === "no_availability") {
    return "Sin cupos compatibles en este momento.";
  }
  if (result.status === "denied") {
    return "Sin acceso a los horarios.";
  }
  const count =
    result.slots.length === 1 ? "1 cupo disponible." : `${result.slots.length} cupos disponibles.`;
  return result.nextCursor === undefined ? count : `${count} Hay más horarios para cargar.`;
}

function SlotSearchResult({
  accompanimentId,
  carried,
  search,
  onRetry,
}: {
  accompanimentId: string;
  carried: CarriedSearch;
  search: PagedSlotSearch;
  onRetry: () => void;
}) {
  const { result } = search;
  if (result === undefined) {
    return <p className="student-portal__loading">Cargando horarios…</p>;
  }

  if (result.status === "error") {
    return (
      <div>
        <p role="alert" className="student-portal__error">
          {result.message}
        </p>
        <div className="student-portal__cta">
          <button
            type="button"
            className="student-portal__btn student-portal__btn--primary"
            onClick={onRetry}
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  if (result.status === "empty") {
    return (
      <div className="student-portal__empty">
        <p className="student-portal__empty-title">No hay horarios para esta modalidad.</p>
        <p>Prueba con otra modalidad.</p>
      </div>
    );
  }

  // Ningún profesional tiene cupos en ninguna modalidad: cambiar el filtro no
  // ayuda, así que se ofrece la coordinación por canal oficial.
  if (result.status === "no_availability") {
    return <OfficialChannelsPanel coordination={result.coordination} />;
  }

  if (result.status === "denied") {
    return (
      <div className="student-portal__empty">
        <p className="student-portal__empty-title">No tienes acceso a estos horarios.</p>
      </div>
    );
  }

  const loadMore = (
    <LoadMoreSlots
      search={search}
      buttonClassName={SECONDARY_BUTTON_CLASS}
      errorClassName="student-portal__error"
    />
  );

  // Sin cupos de esta modalidad entre los cargados, pero quedan páginas (TI4-70).
  if (result.slots.length === 0) {
    return (
      <div className="student-portal__empty">
        <p className="student-portal__empty-title">
          No hay horarios de esta modalidad entre los cargados.
        </p>
        {loadMore}
      </div>
    );
  }

  // La clave devuelve la vista a la primera semana con cupos al cambiar de filtro.
  return (
    <>
      <SlotWeeks
        key={carried.modality}
        slots={result.slots}
        accompanimentId={accompanimentId}
        carried={carried}
      />
      {loadMore}
    </>
  );
}

/**
 * Una semana a la vez: cada cupo es un enlace directo a la confirmación. Al
 * cambiar de semana el foco va al encabezado, que se anuncia una sola vez y
 * evita perderlo cuando el botón pulsado queda deshabilitado en un extremo.
 */
function SlotWeeks({
  slots,
  accompanimentId,
  carried,
}: {
  slots: ReadonlyArray<AgendaSlot>;
  accompanimentId: string;
  carried: CarriedSearch;
}) {
  const weeks = groupSlotsByWeek(slots);
  const [requestedStart, setRequestedStart] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusPending = useRef(false);
  const found = weeks.findIndex((week) => week.start === requestedStart);
  const index = found === -1 ? 0 : found;
  const week = weeks[index];

  useEffect(() => {
    if (focusPending.current) {
      focusPending.current = false;
      headingRef.current?.focus();
    }
  }, [week.start]);

  function goTo(next: number) {
    focusPending.current = true;
    setRequestedStart(weeks[next].start);
  }

  return (
    <section aria-labelledby="slot-week-title" className="student-portal__weeks">
      <h2 id="slot-week-title" ref={headingRef} tabIndex={-1}>
        Semana del {week.label}
      </h2>
      <div className="student-portal__week-nav">
        <button
          type="button"
          className="student-portal__btn student-portal__btn--ghost"
          disabled={index === 0}
          onClick={() => goTo(index - 1)}
        >
          Semana anterior
        </button>
        <button
          type="button"
          className="student-portal__btn student-portal__btn--ghost"
          disabled={index === weeks.length - 1}
          onClick={() => goTo(index + 1)}
        >
          Semana siguiente
        </button>
      </div>
      {week.days.map((day) => (
        <section key={day.date} aria-labelledby={`slot-day-${day.date}`}>
          <h3 id={`slot-day-${day.date}`} className="student-portal__day-title">
            {day.label}
          </h3>
          <ul className="student-portal__list">
            {day.slots.map((slot) => (
              <li key={slot.id} className="student-portal__item">
                <Link
                  to="/estudiante/reservar"
                  search={{
                    slotId: slot.id,
                    accompanimentId,
                    modality: carried.modality === "all" ? undefined : carried.modality,
                    rescheduleAppointmentId: carried.rescheduleAppointmentId,
                  }}
                  className="student-portal__item-link student-portal__slot-link"
                >
                  <span className="sr-only">{day.label}, </span>
                  <span>{formatSlotTimeRange(slot.startAt, slot.endAt)}</span>
                  <span className="student-portal__chip">{modalityLabel(slot.modality)}</span>
                  {slot.spaceLabel && (
                    <span className="student-portal__item-meta">{slot.spaceLabel}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
