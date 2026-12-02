import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import type {
  BookingProfessionalsResult,
  SlotSearchContext,
} from "../../application/agenda/agenda-port.ts";
import { getAgendaPort } from "./schedule-search-data.ts";
import { DeniedState, EmptyState, ErrorState, LoadingState } from "../shared/view-states.tsx";

/**
 * Contexto que la API real exige para buscar y reservar (TI2-123).
 *
 * El acompañamiento sale de los propios y activos: el de la URL si está entre
 * ellos, el único si hay uno y, si hay varios, una elección explícita. Los
 * profesionales los entrega el puerto. La autorización de ambos identificadores
 * vive en el Backend: aquí solo se decide qué pantalla mostrar, sin fixtures.
 */

/** Tope de acompañamientos leídos; un Estudiante tiene muy pocos activos. */
const OWNED_ACCOMPANIMENTS_LIMIT = 50;

function useOwnActiveAccompaniments() {
  // El Backend filtra por estado antes de paginar (TI4-84): los cerrados no
  // ocupan la página y un activo nunca queda fuera del tope.
  const owned = useQuery(api.presentation.accompaniments.listOwnedAccompaniments, {
    paginationOpts: { numItems: OWNED_ACCOMPANIMENTS_LIMIT, cursor: null },
    status: "active",
  });
  return owned?.page;
}

function useBookingProfessionals(accompanimentId: string | undefined, attempt: number) {
  const [entry, setEntry] = useState<{
    key: string;
    result: BookingProfessionalsResult;
  } | null>(null);
  const key = `${accompanimentId ?? ""}:${attempt}`;

  useEffect(() => {
    if (accompanimentId === undefined) {
      return;
    }
    let cancelled = false;
    getAgendaPort()
      .findBookingProfessionals(accompanimentId)
      .then(
        (result) => {
          if (!cancelled) {
            setEntry({ key, result });
          }
        },
        () => {
          if (!cancelled) {
            setEntry({
              key,
              result: {
                status: "error",
                message: "No pudimos cargar tu acompañamiento. Inténtalo de nuevo.",
              },
            });
          }
        },
      );
    return () => {
      cancelled = true;
    };
  }, [accompanimentId, key]);

  return entry?.key === key ? entry.result : undefined;
}

/** Muestra `children` solo con un contexto real; si no, explica qué falta. */
export function BookingContextGate({
  requestedAccompanimentId,
  children,
}: {
  requestedAccompanimentId: string | undefined;
  children: (context: SlotSearchContext) => ReactNode;
}) {
  const [attempt, setAttempt] = useState(0);
  const active = useOwnActiveAccompaniments();
  const accompanimentId =
    active?.find((accompaniment) => accompaniment._id === requestedAccompanimentId)?._id ??
    (active?.length === 1 ? active[0]._id : undefined);
  const professional = useBookingProfessionals(accompanimentId, attempt);

  if (active === undefined) {
    return <BookingContextLoading />;
  }

  if (active.length === 0) {
    return (
      <EmptyState title="No tienes un acompañamiento activo.">
        <p>Para reservar una hora necesitas un acompañamiento activo.</p>
      </EmptyState>
    );
  }

  if (accompanimentId === undefined) {
    return (
      <section aria-labelledby="booking-accompaniment-title">
        <h2 id="booking-accompaniment-title">Elige un acompañamiento</h2>
        <ul className="student-portal__list">
          {active.map((accompaniment) => (
            <li key={accompaniment._id} className="student-portal__item">
              <Link to="/estudiante/horarios" search={{ accompanimentId: accompaniment._id }}>
                {accompaniment.objective}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  if (professional === undefined) {
    return <BookingContextLoading />;
  }

  if (professional.status === "none") {
    return (
      <EmptyState title="Este acompañamiento aún no tiene profesionales disponibles para reservar.">
        <p>Inténtalo más tarde.</p>
      </EmptyState>
    );
  }

  if (professional.status === "denied") {
    return <DeniedState title="No tienes acceso a este acompañamiento." />;
  }

  if (professional.status === "error") {
    return (
      <ErrorState message={professional.message} onRetry={() => setAttempt((count) => count + 1)} />
    );
  }

  return <>{children({ accompanimentId, professionalIds: professional.professionalIds })}</>;
}

function BookingContextLoading() {
  return <LoadingState label="Cargando tu acompañamiento…" />;
}
