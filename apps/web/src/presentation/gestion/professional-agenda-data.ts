import { useEffect, useState } from "react";
import {
  APPOINTMENT_TRANSITIONS,
  findAppointmentTransition,
  toSpaceLabel,
  type AppointmentStatus,
} from "../../../../../convex/domain/index.ts";
import type {
  AgendaAppointment,
  AgendaAppointmentResult,
  ListAppointmentsResult,
  OnlineAccessResult,
  SlotSearchContext,
  SlotSearchResult,
} from "../../application/agenda/agenda-port.ts";
import { isAppointmentUpcoming } from "../estudiante/student-appointment-changes.ts";
import { appointmentChangeLabel } from "./gestion-labels.ts";
import { getAgendaPort, setAgendaPortForTests } from "./professional-availability-data.ts";

/**
 * Lectura y cambios de estado de la agenda del Profesional (TI2-115/TI2-125).
 *
 * Un solo adaptador vigente: reutiliza el singleton del puerto común de
 * agenda (TI2-103) para que agenda, editor y detalle compartan la misma
 * representación de la atención; no se crea una segunda store de reservas.
 * Cuando el adaptador expone suscripciones (API real), la vista se actualiza
 * sola; si no, cae a la lectura puntual. La lectura responde `undefined`
 * mientras carga; los fallos técnicos se traducen al estado `error` tipado y
 * la denegación al estado `denied` genérico sin detalles sensibles.
 *
 * Acá no hay validadores de política: los destinos disponibles se derivan
 * de la tabla canónica `APPOINTMENT_TRANSITIONS` del dominio y cualquier
 * cambio pasa por el puerto, que aplica la misma política que el Backend.
 */
export { getAgendaPort, setAgendaPortForTests };

export function useProfessionalAgenda(attempt: number): ListAppointmentsResult | undefined {
  const [result, setResult] = useState<ListAppointmentsResult | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    const apply = (next: ListAppointmentsResult) => {
      if (!cancelled) {
        setResult(next);
      }
    };
    const port = getAgendaPort();
    if (port.watchAppointments !== undefined) {
      const unsubscribe = port.watchAppointments(apply);
      return () => {
        cancelled = true;
        unsubscribe();
      };
    }
    port.listAppointments().then(apply, () => {
      if (!cancelled) {
        apply({
          status: "error",
          message: "No pudimos cargar la agenda. Inténtalo de nuevo.",
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return result;
}

export function useAgendaAppointment(
  appointmentId: string,
  attempt: number,
): AgendaAppointmentResult | undefined {
  const [result, setResult] = useState<AgendaAppointmentResult | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    const apply = (next: AgendaAppointmentResult) => {
      if (!cancelled) {
        setResult(next);
      }
    };
    const port = getAgendaPort();
    if (port.watchAppointment !== undefined) {
      const unsubscribe = port.watchAppointment(appointmentId, apply);
      return () => {
        cancelled = true;
        unsubscribe();
      };
    }
    port.getAppointment(appointmentId).then(apply, () => {
      if (!cancelled) {
        apply({
          status: "error",
          message: "No pudimos cargar la atención. Inténtalo de nuevo.",
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [appointmentId, attempt]);

  return result;
}

/**
 * Etiquetas legibles de los espacios del catálogo, por identificador.
 *
 * El catálogo es de lectura para cualquier cuenta vigente (`space:read`) y
 * la etiqueta sale de `toSpaceLabel` del dominio. Mientras carga, o si la
 * lectura falla, el mapa queda vacío y la vista omite el espacio en vez de
 * mostrar un identificador interno.
 */
export function useSpaceLabels(): ReadonlyMap<string, string> {
  const [labels, setLabels] = useState<ReadonlyMap<string, string>>(() => new Map());

  useEffect(() => {
    let cancelled = false;
    getAgendaPort()
      .listSpaces()
      .then(
        (result) => {
          if (!cancelled && result.status === "ok") {
            setLabels(new Map(result.spaces.map((space) => [space.id, toSpaceLabel(space)])));
          }
        },
        () => {
          // Sin catálogo la agenda sigue siendo útil: el espacio se omite.
        },
      );
    return () => {
      cancelled = true;
    };
  }, []);

  return labels;
}

/** Cambio de estado ofertado al Profesional, derivado de la tabla canónica. */
export type StatusChangeOption = {
  /** Estado destino del contrato canónico de dominio. */
  readonly to: AppointmentStatus;
  /** Etiqueta operativa de la vista. */
  readonly label: string;
  /** El destino de dominio exige motivo (cancelación por CERETI). */
  readonly requiresReason: boolean;
};

/**
 * Cambios de estado disponibles para una atención (TI2-115/TI2-125, TI2-164).
 *
 * Derivan de `APPOINTMENT_TRANSITIONS` del dominio, sin política local. El
 * reagendamiento tiene su propia sección porque exige elegir un cupo; cancelar
 * por el estudiante pertenece a la vista del Estudiante, y la justificación se
 * resuelve en la revisión de la justificación (TI2-164), no como cambio
 * directo. El instante solo decide qué se muestra, con las mismas condiciones
 * del dominio: la asistencia se registra desde el inicio de la atención y la
 * cancelación solo antes. La autorización y el reloj efectivos son del
 * Backend.
 */
export function statusChangeOptions(
  appointment: Pick<AgendaAppointment, "status" | "startAt">,
  nowMs: number,
): ReadonlyArray<StatusChangeOption> {
  const started = nowMs >= appointment.startAt;
  return APPOINTMENT_TRANSITIONS.filter(
    (transition) =>
      transition.from === appointment.status &&
      !transition.requiresReschedule &&
      transition.to !== "cancelled_by_student" &&
      transition.to !== "no_show_justified" &&
      transition.to !== "no_show_unjustified" &&
      (transition.to === "cancelled_by_cereti" ? !started : started),
  ).map((transition) => ({
    to: transition.to,
    label: appointmentChangeLabel(transition.to),
    requiresReason: transition.requiresReason,
  }));
}

/** Verdadero si el dominio no admite ningún cambio desde el estado. */
export function isFinalAppointmentStatus(status: AppointmentStatus): boolean {
  return !APPOINTMENT_TRANSITIONS.some((transition) => transition.from === status);
}

/**
 * Verdadero si el Profesional puede reagendar la atención: el dominio admite
 * el cambio desde su estado y todavía no empezó (TI2-155). Necesita el
 * acompañamiento y el profesional responsable para buscar los cupos.
 */
export function canProfessionalReschedule(
  appointment: AgendaAppointment,
  nowMs: number,
): appointment is AgendaAppointment & { accompanimentId: string; professionalId: string } {
  return (
    nowMs < appointment.startAt &&
    appointment.accompanimentId !== undefined &&
    appointment.professionalId !== undefined &&
    findAppointmentTransition(appointment.status, "rescheduled") !== undefined
  );
}

/**
 * Atenciones en línea vigentes y futuras: son las que necesitan enlace de
 * Google Meet antes de empezar (TI2-142).
 */
export function needsOnlineLinkCheck(appointment: AgendaAppointment, nowMs: number): boolean {
  return (
    appointment.modality === "online" &&
    isAppointmentUpcoming(appointment.status) &&
    appointment.endAt > nowMs
  );
}

/**
 * Acceso en línea de una atención, con el adaptador de la agenda del
 * Profesional (TI2-164). `undefined` mientras carga.
 */
export function useOnlineAccess(
  appointmentId: string,
  attempt: number,
): OnlineAccessResult | undefined {
  const [entry, setEntry] = useState<{ key: string; result: OnlineAccessResult } | null>(null);
  const key = `${appointmentId}:${attempt}`;

  useEffect(() => {
    let cancelled = false;
    const apply = (result: OnlineAccessResult) => {
      if (!cancelled) {
        setEntry({ key, result });
      }
    };
    getAgendaPort()
      .getOnlineAccess(appointmentId)
      .then(apply, () =>
        apply({
          status: "error",
          message: "No pudimos cargar el acceso en línea. Inténtalo de nuevo.",
        }),
      );
    return () => {
      cancelled = true;
    };
  }, [appointmentId, key]);

  return entry?.key === key ? entry.result : undefined;
}

/**
 * Atenciones en línea de la agenda que todavía no tienen enlace (TI2-164).
 *
 * Los listados nunca traen el enlace (TI2-142): se consulta el acceso de cada
 * atención en línea vigente. Mientras carga, o si una lectura falla, esa
 * atención no se marca: la agenda no afirma algo que no pudo comprobar.
 */
export function usePendingOnlineLinks(
  appointments: ReadonlyArray<AgendaAppointment>,
  nowMs: number,
): ReadonlySet<string> {
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const ids = appointments
    .filter((appointment) => needsOnlineLinkCheck(appointment, nowMs))
    .map((appointment) => appointment.id)
    .join(",");

  useEffect(() => {
    let cancelled = false;
    const targets = ids === "" ? [] : ids.split(",");
    const port = getAgendaPort();
    void Promise.all(
      targets.map((id) =>
        port.getOnlineAccess(id).then(
          (result) => (result.status === "pending" ? id : null),
          () => null,
        ),
      ),
    ).then((found) => {
      if (!cancelled) {
        setPending(new Set(found.filter((id): id is string => id !== null)));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ids]);

  return pending;
}

/**
 * Cupos del profesional para coordinar o reagendar una atención (TI2-164).
 *
 * Usa la misma búsqueda de la reserva (`searchSlots`), que el Backend autoriza
 * para el Profesional asignado. `undefined` mientras carga; cambiar el intento
 * vuelve a buscar.
 */
export function useProfessionalSlots(
  context: SlotSearchContext | undefined,
  attempt: number,
): SlotSearchResult | undefined {
  const [entry, setEntry] = useState<{ key: string; result: SlotSearchResult } | null>(null);
  const accompanimentId = context?.accompanimentId;
  const professionalIds = context?.professionalIds.join(",");
  const key = `${accompanimentId ?? ""}:${professionalIds ?? ""}:${attempt}`;

  useEffect(() => {
    if (accompanimentId === undefined || professionalIds === undefined) {
      return;
    }
    let cancelled = false;
    const apply = (result: SlotSearchResult) => {
      if (!cancelled) {
        setEntry({ key, result });
      }
    };
    getAgendaPort()
      .searchSlots({
        modality: "all",
        context: { accompanimentId, professionalIds: professionalIds.split(",") },
      })
      .then(apply, () =>
        apply({ status: "error", message: "No pudimos cargar los horarios. Inténtalo de nuevo." }),
      );
    return () => {
      cancelled = true;
    };
  }, [accompanimentId, professionalIds, key]);

  return entry?.key === key ? entry.result : undefined;
}
