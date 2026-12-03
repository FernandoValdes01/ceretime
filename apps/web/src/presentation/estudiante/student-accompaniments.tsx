import { useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { toCalendarCallbackStatus } from "../../application/calendar/calendar-link.ts";
import { accompanimentStatusLabel } from "../routes/student-panel-labels.ts";
import { isAuthorizationDenial } from "../shared/authorization-denial.ts";
import { AuditedAccessGate } from "../shared/audited-access-gate.tsx";
import { ReferenceCode } from "../shared/reference-code.tsx";
import { DeniedState, LoadingState } from "../shared/view-states.tsx";
import { StudentPanelErrorBoundary } from "../routes/student-portal.tsx";
import { AccessNeedsEditor } from "./access-needs-editor.tsx";
import { StudentAppointmentsSection } from "./student-appointments.tsx";
import { StudentFollowUpHistory } from "./student-follow-up.tsx";
import { useOwnAccompanimentDetail } from "./student-accompaniments-data.ts";
import type { OwnAccompanimentDetail } from "./student-accompaniments-data.ts";

/**
 * Detalle del acompañamiento propio del Estudiante (TI2-90).
 *
 * Lee solo la query pública ya existente `getAccompaniment`, que el Backend
 * deniega sin filtrar existencia cuando el acompañamiento es ajeno o no
 * existe. La denegación muestra un estado permanente sin reintento; los
 * errores recuperables se lanzan al límite, que ofrece reintento acotado.
 * Muestra el estado con texto (nunca solo con color), el objetivo y
 * las necesidades de acceso propias cuando el contrato las entrega; la vista
 * minimizada no las trae y la fila se omite sin inventar contenido. Un
 * acompañamiento cerrado conserva su vista en solo lectura. No hay UI, texto
 * oculto ni llamada a `getInternalNotes`: las notas internas no pertenecen al
 * Estudiante. Desde TI2-166 muestra el historial de seguimiento del
 * acompañamiento con la vista `shared`, sin nota interna, y permite
 * actualizar las necesidades de acceso para las atenciones futuras.
 */
export function StudentAccompanimentDetailPage({
  accompanimentId,
  calendarStatus,
}: {
  accompanimentId: string;
  calendarStatus?: unknown;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section aria-labelledby="student-accompaniment-detail-title" className="flex flex-col gap-6">
      <h1
        id="student-accompaniment-detail-title"
        ref={headingRef}
        tabIndex={-1}
        className="text-[1.75rem] leading-snug font-semibold text-primary"
      >
        Detalle del acompañamiento
      </h1>
      <p>
        <Link
          to="/estudiante"
          className="inline-flex min-h-[44px] items-center rounded-[0.5rem] px-3 py-2 no-underline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          Volver al inicio
        </Link>
      </p>
      <StudentPanelErrorBoundary subject="el detalle del acompañamiento" level="section">
        <AuditedAccessGate
          target={{ kind: "accompaniment", accompanimentId }}
          loadingLabel="Cargando el detalle…"
          deniedTitle="No tienes acceso a este acompañamiento."
          deniedDescription="Si crees que deberías verlo, consulta los canales oficiales de CERETI."
        >
          <OwnAccompanimentDetailBody
            accompanimentId={accompanimentId}
            calendarStatus={toCalendarCallbackStatus(calendarStatus)}
          />
        </AuditedAccessGate>
      </StudentPanelErrorBoundary>
    </section>
  );
}

function OwnAccompanimentDetailBody({
  accompanimentId,
  calendarStatus,
}: {
  accompanimentId: string;
  calendarStatus?: "connected" | "error";
}) {
  let accompaniment: OwnAccompanimentDetail | undefined;
  try {
    // El hook se invoca primero y en todos los renders: el orden es estable
    // y el try solo clasifica el error ya lanzado, no condiciona la llamada.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    accompaniment = useOwnAccompanimentDetail(accompanimentId);
  } catch (error) {
    if (isAuthorizationDenial(error)) {
      return (
        <DeniedState
          title="No tienes acceso a este acompañamiento."
          description="Si crees que deberías verlo, consulta los canales oficiales de CERETI."
        />
      );
    }
    throw error;
  }

  if (accompaniment === undefined) {
    return <LoadingState label="Cargando el detalle…" />;
  }

  const closed = accompaniment.status === "closed";

  return (
    <>
      {closed ? (
        <p className="rounded-lg border-t-4 border-secondary-container bg-surface-container-low p-6 text-on-surface-variant">
          Este acompañamiento está cerrado y se muestra en solo lectura.
        </p>
      ) : null}
      <dl className="rounded-lg border border-border-low bg-surface-container-lowest p-8">
        {"referenceCode" in accompaniment ? (
          <div className="py-2">
            <dt className="font-semibold text-on-surface">Código</dt>
            <dd className="m-0">
              <ReferenceCode code={accompaniment.referenceCode} />
            </dd>
          </div>
        ) : null}
        <div className="py-2">
          <dt className="font-semibold text-on-surface">Estado</dt>
          <dd className="m-0 text-on-surface">{accompanimentStatusLabel(accompaniment.status)}</dd>
        </div>
        <div className="py-2">
          <dt className="font-semibold text-on-surface">Objetivo</dt>
          <dd className="m-0 text-on-surface">{accompaniment.objective}</dd>
        </div>
        {"accessNeeds" in accompaniment ? (
          <div className="py-2">
            <dt className="font-semibold text-on-surface">Necesidades de acceso</dt>
            <dd className="m-0 whitespace-pre-line text-on-surface">{accompaniment.accessNeeds}</dd>
          </div>
        ) : null}
      </dl>
      {/* Cerrado no admite cambios (TI2-156); la vista minimizada no trae las necesidades. */}
      {!closed && "accessNeeds" in accompaniment ? (
        <AccessNeedsEditor
          accompanimentId={accompanimentId}
          currentAccessNeeds={accompaniment.accessNeeds}
        />
      ) : null}
      <StudentAppointmentsSection
        accompanimentId={accompanimentId}
        calendarStatus={calendarStatus}
        readOnly={closed}
      />
      <StudentFollowUpHistory accompanimentId={accompanimentId} />
    </>
  );
}
