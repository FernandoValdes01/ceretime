import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { isAuthorizationDenial } from "../shared/authorization-denial.ts";
import { AGENDA_TIME_ZONE_LABEL } from "../shared/date-format.ts";
import { PanelErrorBoundary } from "../shared/panel-error-boundary.tsx";
import { ReferenceCode } from "../shared/reference-code.tsx";
import { orderAppointmentsByRelevance } from "../shared/upcoming-appointments.ts";
import { useNow } from "../shared/use-now.ts";
import { deriveAppointmentReferenceCode } from "../../../../../convex/domain/index.ts";
import { DeniedState, EmptyState, LoadingState } from "../shared/view-states.tsx";
import { ACCOMPANIMENT_BACK_LINK, ACCOMPANIMENT_TITLE } from "./assigned-accompaniments-list.tsx";
import { GESTION_FOCUS_VISIBLE } from "./gestion-form-classes.ts";
import {
  appointmentStatusLabel,
  formatAppointmentDate,
  formatAppointmentTimeRange,
} from "./gestion-labels.ts";
import {
  assignedAppointmentsRange,
  useAssignedAppointment,
  useAssignedAppointments,
} from "./practitioner-accompaniments-data.ts";
import { availabilityModalityLabel } from "./professional-availability-labels.ts";

/**
 * Agenda del Practicante en solo lectura (RF-39).
 *
 * Muestra las atenciones de un acompañamiento asignado y el detalle de cada
 * una con la vista minimizada que entrega el Backend: estado, fecha, horario y
 * modalidad, sin espacio, enlace en línea, motivos ni participantes. La
 * autorización vive en Convex: sin asignación vigente la lectura se deniega
 * sin revelar si la atención existe. Sin acciones sobre la atención.
 */

const APPOINTMENT_DENIED_HINT =
  "Si crees que deberías verla, consulta con el Profesional a cargo o con CERETI.";

/** Atenciones del acompañamiento asignado, de la más próxima a la más lejana. */
export function AssignedAppointmentsSection({ accompanimentId }: { accompanimentId: string }) {
  const [range] = useState(() => assignedAppointmentsRange(Date.now()));
  const page = useAssignedAppointments(accompanimentId, range);
  const now = useNow();
  const headingId = "practitioner-appointments-title";

  return (
    <section aria-labelledby={headingId} className="student-portal__section">
      <div className="student-portal__section-head">
        <h2 id={headingId}>Atenciones</h2>
      </div>
      {page === undefined ? (
        <LoadingState label="Cargando las atenciones…" />
      ) : page.items.length === 0 ? (
        <EmptyState title="No hay atenciones en estas fechas.">
          <p>Se muestran las atenciones de 45 días atrás hasta 46 días adelante.</p>
        </EmptyState>
      ) : (
        <>
          <ul role="list" className="m-0 grid list-none gap-3 p-0">
            {orderAppointmentsByRelevance(page.items, now).map((appointment) => (
              <li key={appointment.id}>
                <Link
                  to="/practicante/atenciones/$appointmentId"
                  params={{ appointmentId: appointment.id }}
                  className={`flex flex-col gap-1 rounded-lg border border-border-low bg-surface-container-lowest p-4 text-left text-on-surface no-underline ${GESTION_FOCUS_VISIBLE}`}
                >
                  <span className="font-semibold text-primary underline underline-offset-4">
                    {formatAppointmentDate(appointment.startAt)}
                  </span>
                  <span>{formatAppointmentTimeRange(appointment.startAt, appointment.endAt)}</span>
                  <span className="text-sm text-on-surface-variant">
                    <ReferenceCode code={deriveAppointmentReferenceCode(appointment.id)} /> ·{" "}
                    {appointmentStatusLabel(appointment.status)} ·{" "}
                    {availabilityModalityLabel(appointment.modality)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {page.hasMore ? (
            <p className="m-0 text-sm text-on-surface-variant">
              Se muestran las primeras {page.items.length} atenciones de estas fechas.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

/** Detalle de una atención de un acompañamiento asignado. */
export function PractitionerAppointmentDetailPage({ appointmentId }: { appointmentId: string }) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section aria-labelledby="practitioner-appointment-detail-title" className="text-left">
      <h1
        id="practitioner-appointment-detail-title"
        ref={headingRef}
        tabIndex={-1}
        className={ACCOMPANIMENT_TITLE}
      >
        Detalle de la atención
      </h1>
      <p>
        <Link to="/practicante/acompanamientos" className={ACCOMPANIMENT_BACK_LINK}>
          <span aria-hidden="true">←</span> Volver a acompañamientos
        </Link>
      </p>
      <PanelErrorBoundary key={appointmentId} subject="el detalle de la atención">
        <AssignedAppointmentDetailBody appointmentId={appointmentId} />
      </PanelErrorBoundary>
    </section>
  );
}

function AssignedAppointmentDetailBody({ appointmentId }: { appointmentId: string }) {
  let appointment: ReturnType<typeof useAssignedAppointment>;
  try {
    // El hook se invoca primero y en todos los renders: el try solo clasifica
    // el error ya lanzado por la consulta, no condiciona la llamada.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    appointment = useAssignedAppointment(appointmentId);
  } catch (error) {
    if (isAuthorizationDenial(error)) {
      return (
        <DeniedState
          title="No tienes acceso a esta atención."
          description={APPOINTMENT_DENIED_HINT}
        />
      );
    }
    throw error;
  }

  if (appointment === undefined) {
    return <LoadingState label="Cargando la atención…" />;
  }

  return (
    <>
      <p className="rounded-lg border-t-4 border-secondary-container bg-surface-container-low p-6 text-on-surface-variant">
        Vista de solo lectura: como Practicante consultas el estado, la fecha y la modalidad de la
        atención.
      </p>
      <dl className="m-0 divide-y divide-(--ct-line)">
        <DetailRow label="Código">
          <ReferenceCode code={deriveAppointmentReferenceCode(appointment.id)} />
        </DetailRow>
        <DetailRow label="Estado">{appointmentStatusLabel(appointment.status)}</DetailRow>
        <DetailRow label="Fecha">
          <span className="block">{formatAppointmentDate(appointment.startAt)}</span>
          <span className="block">
            {formatAppointmentTimeRange(appointment.startAt, appointment.endAt)}
          </span>
        </DetailRow>
        <DetailRow label="Modalidad">{availabilityModalityLabel(appointment.modality)}</DetailRow>
        <DetailRow label="Zona horaria">{AGENDA_TIME_ZONE_LABEL}</DetailRow>
      </dl>
    </>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-3">
      <dt className="text-sm font-semibold text-on-surface">{label}</dt>
      <dd className="m-0 text-base text-on-surface">{children}</dd>
    </div>
  );
}
