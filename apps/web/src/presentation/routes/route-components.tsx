import { getRouteApi, Link, Outlet } from "@tanstack/react-router";
import { AccessibilityProvider } from "../accessibility/AccessibilityProvider.tsx";
import { AdminAccountsPage } from "../gestion/admin-accounts.tsx";
import { AdminAuditPage } from "../gestion/admin-audit.tsx";
import { AdminReportsPage } from "../gestion/admin-reports.tsx";
import { AdminSpaceEditorPage } from "../gestion/admin-space-editor.tsx";
import { OfficialRequestFormPage } from "../gestion/official-request-form.tsx";
import {
  ProfessionalAgendaDetailPage,
  ProfessionalAgendaPage,
} from "../gestion/professional-agenda.tsx";
import {
  PractitionerAccompanimentDetailPage,
  PractitionerAccompanimentsPage,
} from "../gestion/practitioner-accompaniments.tsx";
import { PractitionerAppointmentDetailPage } from "../gestion/practitioner-appointments.tsx";
import {
  ProfessionalAccompanimentDetailPage,
  ProfessionalAccompanimentsPage,
} from "../gestion/professional-accompaniments.tsx";
import { ProfessionalAvailabilityPage } from "../gestion/professional-availability-editor.tsx";
import { ProfessionalInternsPage } from "../gestion/professional-interns.tsx";
import { StudentAccompanimentDetailPage } from "../estudiante/student-accompaniments.tsx";
import {
  StudentAppointmentDetailPage,
  StudentAppointmentsPage,
} from "../estudiante/student-appointments-page.tsx";
import { StudentRequestFormPage } from "../estudiante/student-request-form.tsx";
import { StudentRequestDetailPage, StudentRequestsPage } from "../estudiante/student-requests.tsx";
import {
  ProfessionalRequestDetailPage,
  ProfessionalRequestsPage,
} from "../gestion/professional-requests.tsx";
import { retryOwnProfile, useOwnProfileProvisioning } from "../session/own-profile-provisioning.ts";
import { useSessionAndRole, useSessionState } from "../session/session-state.ts";
import { PublicMain, SkipLink } from "./app-shell.tsx";
import { DeniedPage } from "./denied-page.tsx";
import { useDocumentTitle } from "./document-title.ts";
import { IndexPage } from "./index-page.tsx";
import { LoginPage } from "./login-page.tsx";
import { RequireStudent } from "./student-guard.tsx";
import { ADMIN_ROLES, PRACTITIONER_ROLES, PROFESSIONAL_ROLES } from "./staff-portal-roles.ts";
import { PractitionerHome, ProfessionalHome } from "./professional-home.tsx";
import {
  AdminHome,
  AdminLayout,
  PractitionerLayout,
  ProfessionalLayout,
} from "./staff-portals.tsx";
import { RequireStaffRole } from "./staff-guard.tsx";
import { StudentHome, StudentLayout } from "./student-portal.tsx";
import { toRequestListSearch } from "../gestion/paged-requests.ts";
import { ScheduleSearchPage } from "../estudiante/schedule-search.tsx";
import { ReservationFormPage } from "../estudiante/reservation-form.tsx";
import { PrivacyNoticePage } from "../privacidad/privacy-notice-page.tsx";
import { NotificationsPage } from "../avisos/notifications-page.tsx";
import {
  StudentPrivacyPage,
  StudentPrivacyRequestDetailPage,
} from "../privacidad/student-privacy.tsx";
import { AdminPrivacyPage, AdminPrivacyRequestDetailPage } from "../privacidad/admin-privacy.tsx";
import { AdminRetentionPage } from "../privacidad/admin-retention.tsx";

/**
 * Componentes de ruta (TI2-6, TI2-20, TI2-89, TI2-90, TI2-91, TI2-103, TI2-04,
 * TI2-114, TI2-115, TI2-116, TI2-133, TI2-165, TI2-185): puentes delgados entre las definiciones
 * de los archivos de área y las páginas. Viven acá para que las definiciones
 * de ruta no mezclen componentes (regla de fast refresh).
 */
export function RootComponent() {
  return (
    <AccessibilityProvider>
      <SkipLink />
      <Outlet />
    </AccessibilityProvider>
  );
}

export function NotFoundPage() {
  useDocumentTitle("Página no encontrada");
  return (
    <PublicMain>
      <section aria-labelledby="not-found-title">
        <h1 id="not-found-title">Página no encontrada</h1>
        <p>La dirección que abriste no existe o cambió de lugar.</p>
        <p>Revisa el enlace o vuelve al inicio para continuar.</p>
        <p>
          <Link to="/">Volver al inicio</Link>
        </p>
      </section>
    </PublicMain>
  );
}

export function IndexRouteComponent() {
  useDocumentTitle("Acceso institucional");
  return <IndexPage session={useSessionState()} pair={useSessionAndRole()} />;
}

export function LoginRouteComponent() {
  useDocumentTitle("Acceso institucional");
  return <LoginPage session={useSessionState()} />;
}

export function PrivacyNoticeRouteComponent() {
  useDocumentTitle("Aviso de privacidad");
  return (
    <PublicMain>
      <PrivacyNoticePage />
    </PublicMain>
  );
}

export function DeniedRouteComponent() {
  useDocumentTitle("Acceso denegado");
  return (
    <PublicMain>
      <DeniedPage />
    </PublicMain>
  );
}

export function StudentLayoutRouteComponent() {
  const pair = useSessionAndRole();
  const email = pair?.session.status === "authenticated" ? pair.session.email : null;
  const provisioning = useOwnProfileProvisioning(email);
  const account =
    pair?.role.status === "authenticated"
      ? "enabled"
      : provisioning === "failed"
        ? "unavailable"
        : "not-enabled";
  return (
    <RequireStudent session={useSessionState()} pair={pair}>
      <StudentLayout
        account={account}
        onRetry={() => {
          if (email !== null) retryOwnProfile(email);
        }}
      />
    </RequireStudent>
  );
}

export function StudentIndexRouteComponent() {
  useDocumentTitle("Portal del Estudiante");
  return <StudentHome />;
}

export function StudentScheduleRouteComponent() {
  useDocumentTitle("Buscar horarios");
  return <ScheduleSearchPage />;
}

export function StudentReservationRouteComponent() {
  useDocumentTitle("Reservar atención");
  return <ReservationFormPage />;
}

const studentAppointmentDetailApi = getRouteApi("/estudiante/atenciones/$appointmentId");

export function StudentAppointmentsRouteComponent() {
  useDocumentTitle("Atenciones");
  return <StudentAppointmentsPage />;
}

export function StudentAppointmentDetailRouteComponent() {
  useDocumentTitle("Detalle de la atención");
  const { appointmentId } = studentAppointmentDetailApi.useParams();
  return <StudentAppointmentDetailPage appointmentId={appointmentId} />;
}

const studentRequestDetailApi = getRouteApi("/estudiante/solicitudes/$requestId");

const studentAccompanimentDetailApi = getRouteApi("/estudiante/acompanamientos/$accompanimentId");

export function StudentRequestsRouteComponent() {
  useDocumentTitle("Mis solicitudes");
  return <StudentRequestsPage />;
}

export function StudentRequestFormRouteComponent() {
  useDocumentTitle("Nueva solicitud de acompañamiento");
  return <StudentRequestFormPage />;
}

export function StudentRequestDetailRouteComponent() {
  useDocumentTitle("Detalle de la solicitud");
  const { requestId } = studentRequestDetailApi.useParams();
  return <StudentRequestDetailPage requestId={requestId} />;
}

export function StudentAccompanimentDetailRouteComponent() {
  useDocumentTitle("Detalle del acompañamiento");
  const { accompanimentId } = studentAccompanimentDetailApi.useParams();
  // Marcador de retorno del consentimiento de Calendar (TI2-122). La ruta ya
  // lo valida; acá solo se pasa a la página para mostrar el aviso genérico.
  const { calendar } = studentAccompanimentDetailApi.useSearch();
  return (
    <StudentAccompanimentDetailPage accompanimentId={accompanimentId} calendarStatus={calendar} />
  );
}

const studentNotificationsApi = getRouteApi("/estudiante/avisos");

export function StudentNotificationsRouteComponent() {
  useDocumentTitle("Avisos");
  const { calendar } = studentNotificationsApi.useSearch();
  return <NotificationsPage audience="student" calendarStatus={calendar} />;
}

const studentPrivacyDetailApi = getRouteApi("/estudiante/privacidad/$requestId");

export function StudentPrivacyRouteComponent() {
  useDocumentTitle("Privacidad");
  return <StudentPrivacyPage />;
}

export function StudentPrivacyDetailRouteComponent() {
  useDocumentTitle("Solicitud de privacidad");
  const { requestId } = studentPrivacyDetailApi.useParams();
  return <StudentPrivacyRequestDetailPage requestId={requestId} />;
}

export function ProfessionalLayoutRouteComponent() {
  return (
    <RequireStaffRole
      session={useSessionState()}
      pair={useSessionAndRole()}
      allowedRoles={PROFESSIONAL_ROLES}
    >
      <ProfessionalLayout />
    </RequireStaffRole>
  );
}

const professionalNotificationsApi = getRouteApi("/profesional/avisos");

export function ProfessionalNotificationsRouteComponent() {
  useDocumentTitle("Avisos");
  const { calendar } = professionalNotificationsApi.useSearch();
  return <NotificationsPage audience="professional" calendarStatus={calendar} />;
}

export function ProfessionalIndexRouteComponent() {
  useDocumentTitle("Portal del Profesional");
  return <ProfessionalHome />;
}

const professionalRequestsApi = getRouteApi("/profesional/solicitudes");
const professionalRequestDetailApi = getRouteApi("/profesional/solicitudes/$requestId");

// La búsqueda de una ruta hija suma la de sus padres sin validar, así que un
// `?estado=` desconocido llega igual: se vuelve a reducir al filtro válido.
export function ProfessionalRequestsRouteComponent() {
  useDocumentTitle("Solicitudes");
  const search = toRequestListSearch(professionalRequestsApi.useSearch());
  return <ProfessionalRequestsPage search={search} />;
}

export function ProfessionalRequestDetailRouteComponent() {
  useDocumentTitle("Detalle de la solicitud");
  const { requestId } = professionalRequestDetailApi.useParams();
  // El filtro de la bandeja viaja con el detalle para volver con el mismo contexto.
  const search = toRequestListSearch(professionalRequestDetailApi.useSearch());
  return <ProfessionalRequestDetailPage requestId={requestId} listSearch={search} />;
}

export function ProfessionalOfficialRequestRouteComponent() {
  useDocumentTitle("Registrar solicitud por canal oficial");
  return <OfficialRequestFormPage />;
}

const professionalAccompanimentDetailApi = getRouteApi(
  "/profesional/acompanamientos/$accompanimentId",
);

export function ProfessionalAccompanimentsRouteComponent() {
  useDocumentTitle("Acompañamientos");
  return <ProfessionalAccompanimentsPage />;
}

export function ProfessionalAccompanimentDetailRouteComponent() {
  useDocumentTitle("Detalle del acompañamiento");
  const { accompanimentId } = professionalAccompanimentDetailApi.useParams();
  return <ProfessionalAccompanimentDetailPage accompanimentId={accompanimentId} />;
}

export function ProfessionalAvailabilityRouteComponent() {
  useDocumentTitle("Disponibilidad");
  return <ProfessionalAvailabilityPage />;
}

const professionalAgendaDetailApi = getRouteApi("/profesional/agenda/$appointmentId");

export function ProfessionalAgendaRouteComponent() {
  useDocumentTitle("Agenda");
  return <ProfessionalAgendaPage />;
}

export function ProfessionalAgendaDetailRouteComponent() {
  useDocumentTitle("Detalle de la atención");
  const { appointmentId } = professionalAgendaDetailApi.useParams();
  return <ProfessionalAgendaDetailPage appointmentId={appointmentId} />;
}

export function ProfessionalPracticantesRouteComponent() {
  useDocumentTitle("Practicantes");
  return <ProfessionalInternsPage />;
}

export function PractitionerLayoutRouteComponent() {
  return (
    <RequireStaffRole
      session={useSessionState()}
      pair={useSessionAndRole()}
      allowedRoles={PRACTITIONER_ROLES}
    >
      <PractitionerLayout />
    </RequireStaffRole>
  );
}

export function PractitionerIndexRouteComponent() {
  useDocumentTitle("Portal del Practicante");
  return <PractitionerHome />;
}

const practitionerAccompanimentDetailApi = getRouteApi(
  "/practicante/acompanamientos/$accompanimentId",
);

export function PractitionerAccompanimentsRouteComponent() {
  useDocumentTitle("Acompañamientos asignados");
  return <PractitionerAccompanimentsPage />;
}

export function PractitionerAccompanimentDetailRouteComponent() {
  useDocumentTitle("Detalle del acompañamiento");
  const { accompanimentId } = practitionerAccompanimentDetailApi.useParams();
  return <PractitionerAccompanimentDetailPage accompanimentId={accompanimentId} />;
}

const practitionerAppointmentDetailApi = getRouteApi("/practicante/atenciones/$appointmentId");

export function PractitionerAppointmentDetailRouteComponent() {
  useDocumentTitle("Detalle de la atención");
  const { appointmentId } = practitionerAppointmentDetailApi.useParams();
  return <PractitionerAppointmentDetailPage appointmentId={appointmentId} />;
}

export function PractitionerNotificationsRouteComponent() {
  useDocumentTitle("Avisos");
  return <NotificationsPage audience="practitioner" />;
}

export function AdminLayoutRouteComponent() {
  return (
    <RequireStaffRole
      session={useSessionState()}
      pair={useSessionAndRole()}
      allowedRoles={ADMIN_ROLES}
    >
      <AdminLayout />
    </RequireStaffRole>
  );
}

export function AdminIndexRouteComponent() {
  useDocumentTitle("Portal de Administración");
  return <AdminHome />;
}

export function AdminAccountsRouteComponent() {
  useDocumentTitle("Cuentas de personal");
  return <AdminAccountsPage />;
}

export function AdminSpacesRouteComponent() {
  useDocumentTitle("Espacios de atención");
  return <AdminSpaceEditorPage />;
}

const adminPrivacyDetailApi = getRouteApi("/administrador/privacidad/$requestId");

export function AdminPrivacyRouteComponent() {
  useDocumentTitle("Solicitudes de privacidad");
  return <AdminPrivacyPage />;
}

export function AdminPrivacyDetailRouteComponent() {
  useDocumentTitle("Revisar solicitud de privacidad");
  const { requestId } = adminPrivacyDetailApi.useParams();
  return <AdminPrivacyRequestDetailPage requestId={requestId} />;
}

export function AdminRetentionRouteComponent() {
  useDocumentTitle("Conservación de datos");
  return <AdminRetentionPage />;
}

export function AdminReportsRouteComponent() {
  useDocumentTitle("Reportes agregados");
  return <AdminReportsPage />;
}

export function AdminAuditRouteComponent() {
  useDocumentTitle("Bitácora de auditoría");
  return <AdminAuditPage />;
}
