import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { requestStatusLabel } from "../gestion/gestion-labels.ts";
import { toMinimizedAccompaniment } from "../gestion/practitioner-accompaniments-data.ts";
import { formatAgendaShortDate } from "../shared/date-format.ts";
import {
  HOME_CARD,
  HOME_CARD_LINK,
  HOME_CHIP,
  HOME_ICON_TILE,
  HOME_LINK,
  HOME_PRIMARY_ACTION,
  HOME_SECONDARY_ACTION,
} from "../shared/home-classes.ts";
import { AppointmentPreviewContent, HomeSectionTitle } from "../shared/home-section.tsx";
import { Icon } from "../shared/icon.tsx";
import { PanelErrorBoundary } from "../shared/panel-error-boundary.tsx";
import { DeniedState, EmptyState, ErrorState, LoadingState } from "../shared/view-states.tsx";
import {
  HOME_PREVIEW_LIMIT,
  useAccompanimentsPreview,
  useProfessionalUpcoming,
  useTriagePreview,
} from "./professional-home-data.ts";
import { accompanimentStatusLabel } from "./student-panel-labels.ts";

/**
 * Inicios del Profesional y del Practicante (TI2-177).
 *
 * La navegación del encabezado ya lista las secciones, así que el inicio no
 * la repite: resume lo que hay que atender con vistas previas de la agenda,
 * la bandeja de triage y los acompañamientos asignados, y enlaza cada bloque
 * a su sección (TI4-91: nada se anuncia como futuro). Cada bloque carga y
 * falla por su cuenta.
 */
export function ProfessionalHome() {
  return (
    <section aria-labelledby="professional-home-title" className="flex flex-col gap-10 text-left">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 id="professional-home-title" className="m-0">
            Portal del Profesional
          </h1>
          <p className="m-0 text-on-surface-variant">
            Lo que tienes pendiente: tus próximas atenciones, las solicitudes por revisar y tus
            acompañamientos.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/profesional/solicitudes/registrar" className={HOME_PRIMARY_ACTION}>
            <Icon name="send" />
            Registrar solicitud
          </Link>
          <Link to="/profesional/disponibilidad" className={HOME_SECONDARY_ACTION}>
            <Icon name="calendar-clock" />
            Publicar horarios
          </Link>
        </div>
      </div>

      <HomeBlock
        titleId="professional-upcoming-title"
        icon="clock"
        title="Próximas atenciones"
        link={
          <Link to="/profesional/agenda" className={HOME_LINK}>
            Ver agenda
          </Link>
        }
        subject="tus próximas atenciones"
      >
        <UpcomingBody />
      </HomeBlock>

      <div className="grid gap-10 lg:grid-cols-2">
        <HomeBlock
          titleId="professional-triage-title"
          icon="inbox"
          title="Solicitudes por revisar"
          link={
            <Link to="/profesional/solicitudes" className={HOME_LINK}>
              Ver solicitudes
            </Link>
          }
          subject="la bandeja de solicitudes"
        >
          <TriageBody />
        </HomeBlock>

        <HomeBlock
          titleId="professional-accompaniments-title"
          icon="handshake"
          title="Acompañamientos"
          link={
            <Link to="/profesional/acompanamientos" className={HOME_LINK}>
              Ver acompañamientos
            </Link>
          }
          subject="tus acompañamientos"
        >
          <AccompanimentsBody area="professional" />
        </HomeBlock>
      </div>
    </section>
  );
}

export function PractitionerHome() {
  return (
    <section aria-labelledby="practitioner-home-title" className="flex flex-col gap-10 text-left">
      <div className="flex flex-col gap-1">
        <h1 id="practitioner-home-title" className="m-0">
          Portal del Practicante
        </h1>
        <p className="m-0 text-on-surface-variant">
          Consulta en solo lectura los acompañamientos que te asignaron.
        </p>
      </div>
      <HomeBlock
        titleId="practitioner-accompaniments-title"
        icon="handshake"
        title="Acompañamientos asignados"
        link={
          <Link to="/practicante/acompanamientos" className={HOME_LINK}>
            Ver acompañamientos
          </Link>
        }
        subject="tus acompañamientos"
      >
        <AccompanimentsBody area="practitioner" />
      </HomeBlock>
    </section>
  );
}

/** Bloque del inicio: título con ícono, enlace a la sección y su contenido. */
function HomeBlock({
  titleId,
  icon,
  title,
  link,
  subject,
  children,
}: {
  titleId: string;
  icon: "clock" | "inbox" | "handshake";
  title: string;
  link: ReactNode;
  subject: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <HomeSectionTitle id={titleId} icon={icon}>
          {title}
        </HomeSectionTitle>
        {link}
      </div>
      <PanelErrorBoundary subject={subject}>{children}</PanelErrorBoundary>
    </section>
  );
}

function UpcomingBody() {
  const [attempt, setAttempt] = useState(0);
  const result = useProfessionalUpcoming(attempt);

  if (result === undefined) {
    return <LoadingState label="Cargando tus próximas atenciones…" />;
  }
  if (result.status === "error") {
    return <ErrorState message={result.message} onRetry={() => setAttempt((n) => n + 1)} />;
  }
  if (result.status === "denied") {
    return <DeniedState />;
  }
  if (result.appointments.length === 0) {
    return (
      <EmptyState title="No tienes atenciones próximas.">
        <p>Cuando un estudiante reserve uno de tus horarios, aparecerá aquí.</p>
      </EmptyState>
    );
  }
  return (
    <ul className="m-0 grid list-none gap-3 p-0">
      {result.appointments.map(({ appointment, spaceLabel }) => (
        <li key={appointment.id}>
          <Link
            to="/profesional/agenda/$appointmentId"
            params={{ appointmentId: appointment.id }}
            className={HOME_CARD_LINK}
          >
            <AppointmentPreviewContent appointment={appointment} spaceLabel={spaceLabel} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Bandeja de triage resumida. Sus filas no tienen detalle propio hasta que
 * alguien toma la solicitud, así que la acción vive en la sección.
 */
function TriageBody() {
  const page = useTriagePreview();

  if (page === undefined) {
    return <LoadingState label="Cargando la bandeja de solicitudes…" />;
  }
  if (page.page.length === 0) {
    return (
      <EmptyState title="No hay solicitudes por revisar.">
        <p>Las solicitudes nuevas aparecerán aquí para que alguien las tome.</p>
      </EmptyState>
    );
  }
  return (
    <>
      <ul className="m-0 grid list-none gap-3 p-0">
        {page.page.map((request) => (
          <li key={request._id} className={`${HOME_CARD} flex items-center gap-4`}>
            <span className={HOME_ICON_TILE}>
              <Icon name="file-text" className="size-6" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="font-semibold">Solicitud de acompañamiento</span>
              <span className="text-on-surface-variant">
                Registrada el {formatAgendaShortDate(request.createdAt)}
              </span>
            </span>
            <span className={HOME_CHIP}>{requestStatusLabel(request.status)}</span>
          </li>
        ))}
      </ul>
      {page.isDone ? null : (
        <p className="m-0 text-on-surface-variant">
          Mostrando las primeras {HOME_PREVIEW_LIMIT} de la bandeja; el resto está en Solicitudes.
        </p>
      )}
    </>
  );
}

function AccompanimentsBody({ area }: { area: "professional" | "practitioner" }) {
  const page = useAccompanimentsPreview();

  if (page === undefined) {
    return <LoadingState label="Cargando tus acompañamientos…" />;
  }
  const items = page.items.slice(0, HOME_PREVIEW_LIMIT).map(toMinimizedAccompaniment);
  if (items.length === 0) {
    return (
      <EmptyState title="Aún no tienes acompañamientos asignados.">
        <p>Cuando te asignen uno, aparecerá aquí.</p>
      </EmptyState>
    );
  }
  return (
    <ul className="m-0 grid list-none gap-3 p-0">
      {items.map((accompaniment) => {
        const content = (
          <>
            <span className={HOME_ICON_TILE}>
              <Icon name="handshake" className="size-6" />
            </span>
            <span className="min-w-0 flex-1 font-semibold wrap-anywhere">
              {accompaniment.objective}
            </span>
            <span className={HOME_CHIP}>{accompanimentStatusLabel(accompaniment.status)}</span>
          </>
        );
        return (
          <li key={accompaniment._id}>
            {area === "professional" ? (
              <Link
                to="/profesional/acompanamientos/$accompanimentId"
                params={{ accompanimentId: accompaniment._id }}
                className={HOME_CARD_LINK}
              >
                {content}
              </Link>
            ) : (
              <Link
                to="/practicante/acompanamientos/$accompanimentId"
                params={{ accompanimentId: accompaniment._id }}
                className={HOME_CARD_LINK}
              >
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
