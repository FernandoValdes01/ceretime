import { Component, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { REQUEST_PROCESS_STEPS } from "../estudiante/request-process.ts";
import { Speakable } from "../accessibility/Speakable.tsx";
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
import { Icon, type IconName } from "../shared/icon.tsx";
import { DeniedState, EmptyState, ErrorState, LoadingState } from "../shared/view-states.tsx";
import {
  accompanimentStatusLabel,
  formatPanelDate,
  requestStatusLabel,
} from "./student-panel-labels.ts";
import type { UpcomingAppointment } from "../shared/upcoming-appointments.ts";
import {
  useStudentAccompaniments,
  useStudentRequests,
  useStudentSession,
  useStudentUpcomingAppointments,
} from "./student-panel-data.ts";
import { AppShell } from "./app-shell.tsx";
import "./student-portal.css";

/**
 * Estructura del portal del Estudiante (TI2-6, TI2-133, TI2-182).
 *
 * La navegación común vive en `AppShell`: marca el inicio, las pantallas
 * reales del rol y el cierre de sesión. Las vistas cuelgan de este layout
 * tras el mismo guard. Una cuenta sin perfil habilitado y vigente ve su
 * estado en lugar de cada vista: el Backend denegaría todas sus lecturas y
 * cada pantalla mostraría un error de carga. Si el perfil no pudo crearse por
 * un fallo pasajero, se ofrece reintentar en vez de declarar la cuenta no
 * habilitada.
 */
export function StudentLayout({
  account,
  onRetry,
}: {
  account: "enabled" | "not-enabled" | "unavailable";
  onRetry: () => void;
}) {
  if (account === "enabled") return <AppShell area="student" />;
  return (
    <AppShell area="student">
      {account === "unavailable" ? (
        <StudentAccountUnavailable onRetry={onRetry} />
      ) : (
        <StudentAccountNotEnabled />
      )}
    </AppShell>
  );
}

/**
 * La cuenta aún no tiene perfil porque su creación falló por una causa
 * pasajera (TI2-182): no es un estado de la cuenta, así que se ofrece
 * reintentar sin salir del portal.
 */
function StudentAccountUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <section aria-labelledby="student-unavailable-title" className="student-portal__head">
      <span className="student-portal__badge">Estudiante</span>
      <h1 id="student-unavailable-title">Portal del Estudiante</h1>
      <p role="alert" className="student-portal__error">
        No pudimos preparar tu cuenta. Inténtalo de nuevo.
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
    </section>
  );
}

/**
 * Estado de una cuenta de estudiante que no puede operar. Las cuentas
 * `@alu.uct.cl` nacen habilitadas, así que este estado corresponde a una
 * cuenta revocada o inactiva, o a una que no pudo obtener su perfil.
 */
function StudentAccountNotEnabled() {
  return (
    <section aria-labelledby="student-not-enabled-title" className="student-portal__head">
      <span className="student-portal__badge">Estudiante</span>
      <h1 id="student-not-enabled-title">Tu cuenta no está habilitada</h1>
      <p className="student-portal__lead">
        Por ahora no puedes usar el portal del Estudiante con esta cuenta. Si crees que es un error,
        comunícate con CERETI por sus canales oficiales.
      </p>
    </section>
  );
}

/**
 * Panel inicial del Estudiante: resumen con datos propios. Consume solo
 * lecturas públicas ya existentes (identidad, próximas atenciones,
 * solicitudes y acompañamientos propios); la autorización vive en Convex.
 * La jerarquía sigue el panel del mockup (TI2-177): saludo y acciones,
 * próximas atenciones y después el resto, cada sección con sus estados.
 */
export function StudentHome() {
  return (
    <StudentPanelErrorBoundary subject="tu resumen" level="page">
      <StudentPanelContent />
    </StudentPanelErrorBoundary>
  );
}

/**
 * Límite de error del portal del Estudiante: ante una query caída muestra el
 * aviso y un reintento acotado a su nivel, sin contenido protegido. Las
 * secciones del personal usan `PanelErrorBoundary` (TI4-70). El nivel `page`
 * titula con h1; el nivel `section` no repite encabezados.
 */
export class StudentPanelErrorBoundary extends Component<
  {
    children: ReactNode;
    subject: string;
    level: "page" | "section";
    /**
     * Vista propia ante un error. Recibe el motivo (`subject`) y cómo
     * reintentar; si no se indica, conserva el aviso rojo común. Permite que
     * un área use otro lenguaje visual sin duplicar el límite.
     */
    fallback?: (args: { subject: string; retry: () => void }) => ReactNode;
  },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback !== undefined) {
        const retry = () => this.setState({ hasError: false });
        return <>{this.props.fallback({ subject: this.props.subject, retry })}</>;
      }
      if (this.props.level === "section") {
        return (
          <ErrorState
            message={`No pudimos cargar ${this.props.subject}. Inténtalo de nuevo.`}
            onRetry={() => this.setState({ hasError: false })}
          />
        );
      }
      return (
        <section aria-labelledby="student-panel-error-title" className="student-portal__head">
          <h1 id="student-panel-error-title">Portal del Estudiante</h1>
          <p role="alert" className="student-portal__error">
            No pudimos cargar {this.props.subject}. Inténtalo de nuevo.
          </p>
          <div className="student-portal__cta">
            <button
              type="button"
              className="student-portal__btn student-portal__btn--primary"
              onClick={() => this.setState({ hasError: false })}
            >
              Reintentar
            </button>
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}

function StudentPanelContent() {
  // La insignia dice solo el rol (TI2-185). La cuenta pendiente tiene su
  // propia sección y el proceso se ve en cada fila de acompañamiento; la
  // pantalla no anuncia «acompañado» antes de que exista uno.
  const session = useStudentSession();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const ready = session !== undefined;

  useEffect(() => {
    if (ready) {
      headingRef.current?.focus();
    }
  }, [ready]);

  if (!ready) {
    return (
      <section aria-labelledby="student-home-title" className="student-portal__head">
        <span className="student-portal__badge">Estudiante</span>
        <h1 id="student-home-title">Portal del Estudiante</h1>
        <p role="status" className="student-portal__loading">
          Cargando tu resumen…
        </p>
      </section>
    );
  }

  if (session.status === "unauthenticated") {
    return (
      <section aria-labelledby="student-home-title" className="student-portal__head">
        <span className="student-portal__badge">Estudiante</span>
        <h1 id="student-home-title">Portal del Estudiante</h1>
        <p className="student-portal__lead">
          Vuelve al acceso e inicia sesión para ver tu resumen.
        </p>
      </section>
    );
  }

  const greeting = `Hola, ${session.name}`;
  return (
    <div className="flex flex-col gap-10 text-left">
      <section
        aria-labelledby="student-home-title"
        className="flex flex-wrap items-end justify-between gap-6"
      >
        <div className="flex min-w-0 flex-col gap-1">
          <span className="student-portal__badge">Estudiante</span>
          <h1 id="student-home-title" ref={headingRef} tabIndex={-1} className="m-0">
            {greeting}
          </h1>
          <Speakable
            text={`${greeting}. Aquí ves tus próximas atenciones, solicitudes y acompañamientos.`}
            className="m-0 flex items-center gap-2 text-on-surface-variant"
          >
            <Icon name="user" />
            Aquí ves tus próximas atenciones, solicitudes y acompañamientos.
          </Speakable>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/estudiante/solicitudes/nueva" className={HOME_PRIMARY_ACTION}>
            <Icon name="send" />
            Solicitar acompañamiento
          </Link>
          <Link to="/estudiante/horarios" className={HOME_SECONDARY_ACTION}>
            <Icon name="calendar-plus" />
            Buscar horarios
          </Link>
        </div>
      </section>

      <UpcomingAppointmentsSection />

      <StudentRequestsSection />

      <StudentAccompanimentsSection />

      <section aria-labelledby="como-funciona-title" id="como-funciona">
        <HomeSectionTitle id="como-funciona-title" icon="info">
          Cómo funciona el acompañamiento
        </HomeSectionTitle>
        <ol className="m-0 mt-4 grid list-none gap-4 p-0 sm:grid-cols-3">
          {REQUEST_PROCESS_STEPS.map((step, index) => (
            <li key={step.title} className={`${HOME_CARD} flex flex-col gap-2`}>
              <span
                aria-hidden="true"
                className="flex size-10 items-center justify-center rounded-[0.75rem] bg-primary font-semibold text-on-primary"
              >
                {index + 1}
              </span>
              <h3 className="m-0">{step.title}</h3>
              <p className="m-0 text-on-surface-variant">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <HomeShortcut
          titleId="student-follow-up-title"
          title="Acuerdos, tareas y necesidades de acceso"
          icon="list-check"
          text="Están en el detalle de cada acompañamiento: ábrelo para ver los acuerdos y tareas de cada atención y actualizar tus necesidades de acceso."
        >
          <a href="#acompanamientos" className={HOME_LINK}>
            Ver mis acompañamientos
          </a>
        </HomeShortcut>
        <HomeShortcut
          titleId="student-privacy-title"
          title="Solicitudes de privacidad"
          icon="shield-check"
          text="Ejerce tus derechos sobre tus datos: presenta una solicitud y sigue su estado y su plazo de respuesta."
        >
          <Link to="/estudiante/privacidad" className={HOME_LINK}>
            Ir a privacidad
          </Link>
        </HomeShortcut>
      </div>
    </div>
  );
}

/** Acceso a una sección con su explicación; cada región se nombra por su título. */
function HomeShortcut({
  titleId,
  title,
  icon,
  text,
  children,
}: {
  titleId: string;
  title: string;
  icon: IconName;
  text: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={titleId} className={`${HOME_CARD} flex gap-4`}>
      <span className={HOME_ICON_TILE}>
        <Icon name={icon} className="size-6" />
      </span>
      <div className="flex min-w-0 flex-col gap-2">
        <h2 id={titleId} className="m-0 text-lg">
          {title}
        </h2>
        <p className="m-0 text-on-surface-variant">{text}</p>
        {children}
      </div>
    </section>
  );
}

/** Próximas atenciones con su bloque de fecha, como el panel del mockup. */
function UpcomingAppointmentsSection() {
  return (
    <section aria-labelledby="student-attentions-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <HomeSectionTitle id="student-attentions-title" icon="clock">
          Próximas atenciones
        </HomeSectionTitle>
        <Link to="/estudiante/atenciones" className={HOME_LINK}>
          Ver mis atenciones
        </Link>
      </div>
      <StudentPanelErrorBoundary subject="tus próximas atenciones" level="section">
        <UpcomingAppointmentsBody />
      </StudentPanelErrorBoundary>
    </section>
  );
}

function UpcomingAppointmentsBody() {
  const [attempt, setAttempt] = useState(0);
  const result = useStudentUpcomingAppointments(attempt);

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
        <p>Busca un horario disponible para agendar dentro de tu acompañamiento.</p>
      </EmptyState>
    );
  }

  return (
    <ul className="m-0 mt-4 grid list-none gap-3 p-0">
      {result.appointments.map(({ appointment, spaceLabel }) => (
        <li key={appointment.id}>
          <UpcomingAppointmentCard appointment={appointment} spaceLabel={spaceLabel} />
        </li>
      ))}
    </ul>
  );
}

/** Tarjeta de una atención próxima; toda la tarjeta abre el detalle. */
function UpcomingAppointmentCard({
  appointment,
  spaceLabel,
}: {
  appointment: UpcomingAppointment["appointment"];
  spaceLabel: string | undefined;
}) {
  return (
    <Link
      to="/estudiante/atenciones/$appointmentId"
      params={{ appointmentId: appointment.id }}
      className={HOME_CARD_LINK}
    >
      <AppointmentPreviewContent appointment={appointment} spaceLabel={spaceLabel} />
    </Link>
  );
}

/** Sección de solicitudes propias con sus estados de carga, vacío y éxito. */
function StudentRequestsSection() {
  return (
    <section aria-labelledby="student-requests-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <HomeSectionTitle id="student-requests-title" icon="file-text">
          Solicitudes
        </HomeSectionTitle>
        <Link to="/estudiante/solicitudes" className={HOME_LINK}>
          Ver mis solicitudes
        </Link>
      </div>
      <StudentPanelErrorBoundary subject="tus solicitudes" level="section">
        <StudentRequestsBody />
      </StudentPanelErrorBoundary>
    </section>
  );
}

function StudentRequestsBody() {
  const requests = useStudentRequests();

  if (requests === undefined) {
    return <LoadingState label="Cargando tus solicitudes…" />;
  }

  if (requests.page.length === 0) {
    return (
      <EmptyState title="Aún no tienes solicitudes registradas.">
        <p>Cuando envíes tu primera solicitud, aparecerá aquí con su estado.</p>
      </EmptyState>
    );
  }

  return (
    <>
      <ul className="m-0 mt-4 grid list-none gap-3 p-0">
        {requests.page.map((request) => (
          <li key={request._id}>
            <Link
              to="/estudiante/solicitudes/$requestId"
              params={{ requestId: request._id }}
              className={HOME_CARD_LINK}
            >
              <span className={HOME_ICON_TILE}>
                <Icon name="file-text" className="size-6" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-semibold">Solicitud de acompañamiento</span>
                <span className="text-on-surface-variant">
                  Registrada el {formatPanelDate(request.createdAt)}
                </span>
              </span>
              <span className={HOME_CHIP}>{requestStatusLabel(request.status)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {requests.isDone ? null : (
        <p className="student-portal__hint mt-3">Mostrando las más recientes.</p>
      )}
    </>
  );
}

/** Sección de acompañamientos propios con sus estados de carga, vacío y éxito. */
function StudentAccompanimentsSection() {
  return (
    <section aria-labelledby="student-accompaniments-title" id="acompanamientos">
      <HomeSectionTitle id="student-accompaniments-title" icon="handshake">
        Acompañamientos
      </HomeSectionTitle>
      <StudentPanelErrorBoundary subject="tus acompañamientos" level="section">
        <StudentAccompanimentsBody />
      </StudentPanelErrorBoundary>
    </section>
  );
}

function StudentAccompanimentsBody() {
  const accompaniments = useStudentAccompaniments();

  if (accompaniments === undefined) {
    return <LoadingState label="Cargando tus acompañamientos…" />;
  }

  if (accompaniments.page.length === 0) {
    return (
      <EmptyState title="Aún no tienes acompañamientos asignados.">
        <p>Cuando un profesional te asigne un acompañamiento, lo verás aquí.</p>
      </EmptyState>
    );
  }

  return (
    <>
      <ul className="m-0 mt-4 grid list-none gap-3 p-0">
        {accompaniments.page.map((accompaniment) => (
          <li key={accompaniment._id}>
            <Link
              to="/estudiante/acompanamientos/$accompanimentId"
              params={{ accompanimentId: accompaniment._id }}
              className={HOME_CARD_LINK}
            >
              <span className={HOME_ICON_TILE}>
                <Icon name="handshake" className="size-6" />
              </span>
              <span className="min-w-0 flex-1 font-semibold">{accompaniment.objective}</span>
              <span className={HOME_CHIP}>{accompanimentStatusLabel(accompaniment.status)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {accompaniments.isDone ? null : (
        <p className="student-portal__hint mt-3">Mostrando los más recientes.</p>
      )}
    </>
  );
}
