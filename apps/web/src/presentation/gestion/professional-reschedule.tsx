import { useEffect, useRef, useState } from "react";
import type { AgendaAppointment } from "../../application/agenda/agenda-port.ts";
import {
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "../estudiante/student-page-classes.ts";
import { getAgendaPort, useProfessionalSlots } from "./professional-agenda-data.ts";
import { SlotSelectField } from "./professional-slot-select.tsx";
import { selectedSlotOf, slotCommandFailureMessage } from "./professional-slots.ts";

const RESCHEDULE_FALLBACK = "No pudimos cambiar el horario. Inténtalo de nuevo.";
const SLOT_REQUIRED_MESSAGE = "Elige el nuevo horario.";

/**
 * Reagendar desde la agenda del Profesional (TI2-164).
 *
 * Ofrece los cupos publicados del profesional responsable con la misma
 * búsqueda de la reserva; el Backend revalida el cupo, los cruces y los
 * profesionales adicionales, y si responde error la atención conserva su
 * horario. Desde el inicio de la atención no se muestra (TI2-155). Si un
 * cambio de sala o de disponibilidad dejó la atención fuera de lo publicado
 * (`needsCoordination`, TI2-156), la sección lo explica primero: reagendar o
 * cancelar es la solución que coordina el Profesional.
 */
export function RescheduleSection({
  appointment,
  onRescheduled,
}: {
  appointment: AgendaAppointment & { accompanimentId: string; professionalId: string };
  onRescheduled: () => void;
}) {
  const [open, setOpen] = useState(appointment.needsCoordination === true);
  const [attempt, setAttempt] = useState(0);
  const [slotId, setSlotId] = useState("");
  const [slotError, setSlotError] = useState<string | null>(null);
  const [resultError, setResultError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const confirmationRef = useRef<HTMLParagraphElement>(null);
  const slots = useProfessionalSlots(
    open
      ? {
          accompanimentId: appointment.accompanimentId,
          professionalIds: [appointment.professionalId],
        }
      : undefined,
    attempt,
  );
  const search = slots.result;

  useEffect(() => {
    if (confirmed) {
      confirmationRef.current?.focus();
    }
  }, [confirmed]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) {
      return;
    }
    setResultError(null);
    setConfirmed(false);
    const slot = selectedSlotOf(search, slotId);
    if (slot === undefined) {
      setSlotError(SLOT_REQUIRED_MESSAGE);
      return;
    }
    setSlotError(null);
    setPending(true);
    try {
      const outcome = await getAgendaPort().rescheduleAppointment({
        appointmentId: appointment.id,
        slot,
      });
      if (outcome.status === "rescheduled") {
        setConfirmed(true);
        setSlotId("");
        setOpen(false);
        onRescheduled();
      } else {
        setResultError(slotCommandFailureMessage(outcome));
        // El cupo elegido pudo ocuparse: se vuelve a buscar para que no siga en la lista.
        setAttempt((value) => value + 1);
      }
    } catch {
      setResultError(RESCHEDULE_FALLBACK);
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="reschedule-title" className="student-portal__section">
      <div className="student-portal__section-head">
        <h2 id="reschedule-title">Reagendar</h2>
      </div>
      {appointment.needsCoordination === true ? (
        <p className="m-0 font-semibold">
          Requiere coordinación: un cambio de sala o de disponibilidad dejó esta atención fuera de
          lo publicado. Elige otro horario o cancela la atención con un motivo para el estudiante.
        </p>
      ) : null}
      {confirmed ? (
        <p ref={confirmationRef} tabIndex={-1} role="status">
          Horario cambiado. El estudiante recibirá el aviso del cambio.
        </p>
      ) : null}
      {open ? (
        <form onSubmit={handleSubmit} noValidate className="mt-4 flex flex-col gap-4">
          <SlotSelectField
            id="reschedule-slot"
            label="Nuevo horario"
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
          />
          {resultError === null ? null : (
            <p role="alert" className="student-portal__error">
              {resultError}
            </p>
          )}
          {search?.status === "ok" ? (
            <div className="student-portal__cta">
              <button
                type="submit"
                className={`${PRIMARY_BUTTON_CLASS} w-fit aria-disabled:cursor-not-allowed aria-disabled:opacity-60`}
                aria-disabled={pending}
                aria-busy={pending}
              >
                {pending ? "Cambiando…" : "Cambiar horario"}
              </button>
            </div>
          ) : null}
        </form>
      ) : (
        <div className="student-portal__cta">
          <button
            type="button"
            className={`${SECONDARY_BUTTON_CLASS} w-fit`}
            onClick={() => {
              setOpen(true);
              setConfirmed(false);
            }}
          >
            Elegir otro horario
          </button>
        </div>
      )}
    </section>
  );
}
