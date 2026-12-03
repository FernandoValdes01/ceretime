import { useEffect, useId, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { Id } from "../../../../../convex/_generated/dataModel";
import {
  MAX_APPOINTMENT_PROFESSIONALS,
  normalizeAppointmentProfessionals,
  type AccompanimentStatus,
} from "../../../../../convex/domain/index.ts";
import { PRIMARY_BUTTON_CLASS } from "../estudiante/student-page-classes.ts";
import { isAuthorizationDenial } from "../shared/authorization-denial.ts";
import { DeniedState, LoadingState } from "../shared/view-states.tsx";
import { GESTION_FOCUS_VISIBLE, GESTION_HINT, GESTION_LABEL } from "./gestion-form-classes.ts";
import { formatAppointmentDate, formatAppointmentTimeRange } from "./gestion-labels.ts";
import { getAgendaPort, useProfessionalSlots } from "./professional-agenda-data.ts";
import {
  useAccompanimentProfessionals,
  useAccompanimentStudentAvailability,
  type AccompanimentProfessionals,
} from "./professional-accompaniments-data.ts";
import { SlotSelectField } from "./professional-slot-select.tsx";
import {
  generalAvailabilityLabel,
  type RequestGeneralAvailability,
} from "./request-context-labels.ts";
import { isWithinStudentAvailability } from "./student-availability-match.ts";
import { selectedSlotOf, slotCommandFailureMessage } from "./professional-slots.ts";

/**
 * Coordinar una atención con varios profesionales (TI2-142, TI2-164).
 *
 * El Profesional que coordina es el responsable: se ofrecen sus cupos
 * publicados con la misma búsqueda de la reserva, y puede sumar a otros
 * profesionales asignados al acompañamiento. El Backend confirma que cada
 * adicional sigue asignado y que su disponibilidad cubre el horario, y evita
 * cruces de todos los participantes; si alguno no puede, responde sin crear la
 * atención. Solo se ofrece con el acompañamiento activo.
 */

const SLOT_REQUIRED_MESSAGE = "Elige el horario de la atención.";
const BOOK_FALLBACK = "No pudimos coordinar la atención. Inténtalo de nuevo.";
/**
 * El responsable ocupa uno de los lugares de `MAX_APPOINTMENT_PROFESSIONALS`;
 * los demás quedan para los adicionales. La selección se detiene en ese tope
 * para no enviar una reserva que el Backend rechazaría como conflicto.
 */
const MAX_ADDITIONAL_PROFESSIONALS = MAX_APPOINTMENT_PROFESSIONALS - 1;
const TOO_MANY_PROFESSIONALS_MESSAGE = `Puedes coordinar hasta ${MAX_APPOINTMENT_PROFESSIONALS} profesionales por atención, contando al responsable.`;

export function CoordinationSection({
  accompanimentId,
  status,
}: {
  accompanimentId: Id<"accompaniments">;
  status: AccompanimentStatus;
}) {
  if (status !== "active") {
    return null;
  }
  return (
    <section aria-labelledby="coordination-title" className="student-portal__section">
      <div className="student-portal__section-head">
        <h2 id="coordination-title">Coordinar una atención</h2>
      </div>
      <CoordinationBody accompanimentId={accompanimentId} />
    </section>
  );
}

function CoordinationBody({ accompanimentId }: { accompanimentId: Id<"accompaniments"> }) {
  let professionals: AccompanimentProfessionals | undefined;
  try {
    // Hook primero y en todos los renders: el try solo clasifica el error.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    professionals = useAccompanimentProfessionals(accompanimentId);
  } catch (error) {
    if (isAuthorizationDenial(error)) {
      return <DeniedState title="No tienes acceso a la agenda de este acompañamiento." />;
    }
    throw error;
  }

  if (professionals === undefined) {
    return <LoadingState label="Cargando los profesionales…" />;
  }
  const caller = professionals.assigned.find((professional) => professional.isCaller);
  if (caller === undefined) {
    return <p className="m-0">Solo un profesional asignado puede coordinar atenciones.</p>;
  }
  return (
    <CoordinationForm
      accompanimentId={accompanimentId}
      callerId={caller.userId}
      others={professionals.assigned.filter((professional) => !professional.isCaller)}
    />
  );
}

/**
 * Disponibilidad general que el Estudiante indicó en la solicitud de origen,
 * o `null` si no la hay o aún carga. Solo ordena la lista: sin ella se
 * coordina igual con todos los horarios, así que un error al leerla no
 * bloquea la coordinación.
 */
function useStudentAvailability(
  accompanimentId: Id<"accompaniments">,
): RequestGeneralAvailability | null {
  let availability: RequestGeneralAvailability | null | undefined;
  try {
    // Hook primero y en todos los renders: el try solo descarta el error.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    availability = useAccompanimentStudentAvailability(accompanimentId);
  } catch {
    return null;
  }
  return availability ?? null;
}

type Confirmed = {
  readonly appointmentId: string;
  readonly startAt: number;
  readonly endAt: number;
};

function CoordinationForm({
  accompanimentId,
  callerId,
  others,
}: {
  accompanimentId: Id<"accompaniments">;
  callerId: string;
  others: AccompanimentProfessionals["assigned"];
}) {
  const studentAvailability = useStudentAvailability(accompanimentId);
  const [attempt, setAttempt] = useState(0);
  const [slotId, setSlotId] = useState("");
  const [additional, setAdditional] = useState<ReadonlySet<string>>(() => new Set());
  const [slotError, setSlotError] = useState<string | null>(null);
  const [resultError, setResultError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmed, setConfirmed] = useState<Confirmed | null>(null);
  const confirmationRef = useRef<HTMLParagraphElement>(null);
  const ids = useId();
  const slots = useProfessionalSlots({ accompanimentId, professionalIds: [callerId] }, attempt);
  const search = slots.result;

  useEffect(() => {
    if (confirmed !== null) {
      confirmationRef.current?.focus();
    }
  }, [confirmed]);

  function toggle(professionalId: string, checked: boolean) {
    setAdditional((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(professionalId);
      } else {
        next.delete(professionalId);
      }
      return next;
    });
    setResultError(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) {
      return;
    }
    setResultError(null);
    setConfirmed(null);
    const slot = selectedSlotOf(search, slotId);
    if (slot === undefined) {
      setSlotError(SLOT_REQUIRED_MESSAGE);
      return;
    }
    setSlotError(null);
    const professionals = normalizeAppointmentProfessionals({
      professionalId: slot.professionalId,
      additionalProfessionalIds: [...additional],
    });
    if (professionals.status === "rejected") {
      setResultError(
        professionals.cause === "too_many_professionals"
          ? TOO_MANY_PROFESSIONALS_MESSAGE
          : BOOK_FALLBACK,
      );
      return;
    }
    setPending(true);
    try {
      const outcome = await getAgendaPort().reserveSlot({
        slotId: slot.id,
        booking: {
          accompanimentId,
          slot,
          additionalProfessionalIds: professionals.additionalProfessionalIds,
        },
      });
      if (outcome.status === "confirmed") {
        setConfirmed({
          appointmentId: outcome.reservation.id,
          startAt: slot.startAt,
          endAt: slot.endAt,
        });
        setSlotId("");
        setAdditional(new Set());
      } else {
        setResultError(slotCommandFailureMessage(outcome));
      }
      // Con éxito o con un cupo ocupado, la lista vuelve a buscar los cupos libres.
      setAttempt((value) => value + 1);
    } catch {
      setResultError(BOOK_FALLBACK);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <p className="m-0">
        Agenda la atención en uno de tus horarios publicados. Si sumas profesionales, todos deben
        tener disponibilidad en ese horario; el estudiante y cada profesional reciben el aviso.
      </p>
      {studentAvailability === null ? null : (
        <p className="m-0">
          El estudiante indicó que puede asistir:{" "}
          <strong>{generalAvailabilityLabel(studentAvailability)}</strong>. Los horarios que
          coinciden aparecen primero en la lista.
        </p>
      )}
      {confirmed === null ? null : (
        <p ref={confirmationRef} tabIndex={-1} role="status">
          Atención coordinada para el {formatAppointmentDate(confirmed.startAt)},{" "}
          {formatAppointmentTimeRange(confirmed.startAt, confirmed.endAt)}{" "}
          <Link
            to="/profesional/agenda/$appointmentId"
            params={{ appointmentId: confirmed.appointmentId }}
            className={`font-semibold text-primary underline ${GESTION_FOCUS_VISIBLE}`}
          >
            Ver la atención en la agenda
          </Link>
        </p>
      )}
      <form onSubmit={handleSubmit} noValidate className="mt-4 flex flex-col gap-4">
        <SlotSelectField
          id={`${ids}-slot`}
          label="Horario"
          search={search}
          more={slots}
          value={slotId}
          onChange={(next) => {
            setSlotId(next);
            setSlotError(null);
            setResultError(null);
          }}
          onRetry={() => setAttempt((value) => value + 1)}
          disabled={pending}
          error={slotError}
          isPreferred={
            studentAvailability === null
              ? undefined
              : (slot) => isWithinStudentAvailability(slot, studentAvailability)
          }
        />
        {others.length === 0 ? (
          <p className="m-0">
            No hay otros profesionales asignados a este acompañamiento. Puedes asignarlos en
            «Profesionales del acompañamiento».
          </p>
        ) : (
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className={GESTION_LABEL}>Profesionales adicionales (opcional)</legend>
            <p className={GESTION_HINT}>
              Tú atiendes como responsable. Puedes sumar hasta {MAX_ADDITIONAL_PROFESSIONALS}{" "}
              profesionales adicionales.
            </p>
            {others.map((professional) => (
              <label key={professional.userId} className="flex min-h-[44px] items-center gap-3">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={additional.has(professional.userId)}
                  disabled={pending}
                  onChange={(event) => toggle(professional.userId, event.target.checked)}
                />
                <span>{professional.fullName}</span>
              </label>
            ))}
          </fieldset>
        )}
        {resultError === null ? null : (
          <p role="alert" className="student-portal__error">
            {resultError}
          </p>
        )}
        {search?.status === "ok" ? (
          <button
            type="submit"
            className={`${PRIMARY_BUTTON_CLASS} w-fit aria-disabled:cursor-not-allowed aria-disabled:opacity-60`}
            aria-disabled={pending}
            aria-busy={pending}
          >
            {pending ? "Coordinando…" : "Coordinar atención"}
          </button>
        ) : null}
      </form>
    </>
  );
}
