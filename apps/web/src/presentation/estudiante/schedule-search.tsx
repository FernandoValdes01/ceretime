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
import { Icon } from "../shared/icon.tsx";
import { ErrorState } from "../shared/view-states.tsx";
import { BookingSteps } from "./booking-steps.tsx";
import { FOCUS_CLASS, SECONDARY_BUTTON_CLASS } from "./student-page-classes.ts";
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
    <section aria-labelledby="schedule-search-title" className="text-left">
      {rescheduleAppointmentId === undefined ? (
        <p className="m-0 mb-4">
          <Link to="/estudiante" className={BACK_LINK_CLASS}>
            <Icon name="arrow-left" />
            Volver al inicio
          </Link>
        </p>
      ) : null}
      <BookingSteps current={1} />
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
  // El desenlace ya se anuncia en la región viva de arriba: carga, vacío
  // y denegación usan el aspecto compartido de view-states sin repetir el anuncio.
  if (result === undefined) {
    return <p className="view-state view-state--loading">Cargando horarios…</p>;
  }

  if (result.status === "error") {
    return <ErrorState message={result.message} onRetry={onRetry} />;
  }

  if (result.status === "empty") {
    return (
      <div className="view-state view-state--empty">
        <p className="view-state__title">No hay horarios para esta modalidad.</p>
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
      <div className="view-state view-state--denied">
        <p className="view-state__title">No tienes acceso a estos horarios.</p>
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
      <div className="view-state view-state--empty">
        <p className="view-state__title">No hay horarios de esta modalidad entre los cargados.</p>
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
    <section
      aria-labelledby="slot-week-title"
      className="flex flex-col gap-5 rounded-xl border border-border-low bg-surface-container-lowest p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="slot-week-title"
          ref={headingRef}
          tabIndex={-1}
          className="m-0 flex w-full items-center gap-2 text-xl"
        >
          <Icon name="calendar" className="text-primary" />
          Semana del {week.label}
        </h2>
        <button
          type="button"
          className={WEEK_BUTTON_CLASS}
          disabled={index === 0}
          onClick={() => goTo(index - 1)}
        >
          <Icon name="chevron-left" />
          Semana anterior
        </button>
        <button
          type="button"
          className={WEEK_BUTTON_CLASS}
          disabled={index === weeks.length - 1}
          onClick={() => goTo(index + 1)}
        >
          Semana siguiente
          <Icon name="chevron-right" />
        </button>
      </div>
      {week.days.map((day) => (
        <section key={day.date} aria-labelledby={`slot-day-${day.date}`}>
          <h3 id={`slot-day-${day.date}`} className="m-0 flex items-center gap-2 text-lg">
            <Icon name="clock" className="text-primary" />
            {day.label}
          </h3>
          <ul className="m-0 mt-3 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {day.slots.map((slot) => (
              <li key={slot.id}>
                <Link
                  to="/estudiante/reservar"
                  search={{
                    slotId: slot.id,
                    accompanimentId,
                    modality: carried.modality === "all" ? undefined : carried.modality,
                    rescheduleAppointmentId: carried.rescheduleAppointmentId,
                  }}
                  className={SLOT_LINK_CLASS}
                >
                  <span className="sr-only">{day.label}, </span>
                  <span className="text-lg font-semibold">
                    {formatSlotTimeRange(slot.startAt, slot.endAt)}
                  </span>
                  <span className="flex items-center gap-1.5 text-sm text-on-surface-variant">
                    <Icon
                      name={slot.modality === "online" ? "video" : "map-pin"}
                      className="size-4"
                    />
                    {modalityLabel(slot.modality)}
                  </span>
                  {slot.spaceLabel && (
                    <span className="text-sm text-on-surface-variant">{slot.spaceLabel}</span>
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

/* Estilo de la búsqueda (TI2-177): selector de horas del mockup sobre DESIGN.md. */
const BACK_LINK_CLASS = `inline-flex min-h-11 items-center gap-2 rounded-[0.5rem] font-semibold text-primary no-underline hover:underline ${FOCUS_CLASS}`;

const WEEK_BUTTON_CLASS = `inline-flex min-h-11 items-center gap-2 rounded-[0.5rem] border border-border-low bg-surface-container-lowest px-3 py-2 font-semibold text-primary disabled:cursor-not-allowed disabled:text-on-surface-variant disabled:opacity-60 not-disabled:hover:bg-surface-container-low ${FOCUS_CLASS}`;

/** Cada cupo es una tarjeta enlace completa: hora destacada y modalidad debajo. */
const SLOT_LINK_CLASS = `flex min-h-12 flex-col items-start gap-1 rounded-[0.75rem] border border-outline-variant bg-surface-container-lowest px-4 py-3 text-on-surface no-underline hover:border-primary hover:bg-surface-container-low ${FOCUS_CLASS}`;
