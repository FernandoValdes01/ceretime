import { useState } from "react";
import { Link } from "@tanstack/react-router";
import type { CalendarCallbackStatus } from "../../application/calendar/calendar-link.ts";
import { isCalendarActionableStatus } from "../../../../../convex/domain/index.ts";
import {
  appointmentStatusLabel,
  formatAppointmentDateTime,
  modalityLabel,
} from "./agenda-labels.ts";
import {
  startCalendarLink,
  useConfirmCalendarLinkOnReturn,
} from "../avisos/calendar-link-actions.ts";
import { downloadCalendarFile } from "./calendar-download.ts";
import { appointmentStatusToneClasses } from "./student-status-tones.ts";
import {
  useAddAppointmentToGoogleCalendar,
  useAppointmentCalendarFile,
  useCalendarConnection,
  useOwnAccompanimentAppointments,
  type OwnAppointmentSummary,
} from "./student-accompaniments-data.ts";

/**
 * Atenciones del acompañamiento y acciones de calendario (TI2-122).
 *
 * La sección es explícita: primero muestra el estado real de la conexión de
 * Google Calendar y luego ofrece, por atención programada o reagendada,
 * agregarla al calendario o descargar el `.ics`. Un fallo del proveedor nunca
 * oculta la atención ni revierte la reserva: se muestra un aviso genérico y el
 * archivo de respaldo. No se leen calendarios ni se muestran tokens, correo de
 * Google o detalles del proveedor.
 *
 * Desde TI2-172 cada atención muestra su sincronización automática (TI2-162):
 * pendiente, sincronizada o con error. Un error nunca muestra la reserva como
 * fallida; si Google perdió el permiso, se pide volver a vincular. Al volver
 * de la autorización, el vínculo se confirma en el Backend.
 */

type Notice = {
  readonly kind: "success" | "error" | "info";
  readonly text: string;
};

const NOTICE_STYLES: Record<Notice["kind"], string> = {
  success: "border-primary bg-surface-container-low text-on-surface",
  error: "border-error bg-surface-container-low text-on-surface",
  info: "border-secondary-container bg-surface-container-low text-on-surface-variant",
};

function NoticeBox({ notice }: { notice: Notice }) {
  return (
    <p
      role={notice.kind === "error" ? "alert" : "status"}
      className={`rounded-lg border-t-4 p-4 text-sm ${NOTICE_STYLES[notice.kind]}`}
    >
      {notice.text}
    </p>
  );
}

function ConnectionCard({
  title,
  description,
  actionLabel,
  connecting,
  onConnect,
}: {
  title: string;
  description: string;
  actionLabel: string;
  connecting: boolean;
  onConnect: () => void;
}) {
  return (
    <div className="rounded-lg border border-border-low bg-surface-container-lowest p-6">
      <p className="mb-2 font-semibold text-on-surface">{title}</p>
      <p className="mb-4 text-sm text-on-surface-variant">{description}</p>
      <button
        type="button"
        onClick={onConnect}
        disabled={connecting}
        aria-busy={connecting}
        className="min-h-[44px] cursor-pointer rounded-[0.5rem] bg-primary px-4 py-2 font-semibold text-on-primary focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-60"
      >
        {connecting ? "Conectando…" : actionLabel}
      </button>
    </div>
  );
}

/**
 * Atención que todavía se sincroniza: vigente y futura. Al volver a vincular,
 * el Backend solo recorre estas, así que un error de una cancelada o pasada
 * no se corrige y no debe pedir volver a conectar.
 */
function isCalendarSyncCurrent(appointment: OwnAppointmentSummary, now: number): boolean {
  return isCalendarActionableStatus(appointment.status) && appointment.startAt > now;
}

/** Estado de la sincronización automática de una atención, en texto. */
function calendarSyncText(appointment: OwnAppointmentSummary, now: number): string | null {
  if (appointment.calendarSyncStatus === "error" && !isCalendarSyncCurrent(appointment, now)) {
    return null;
  }
  switch (appointment.calendarSyncStatus) {
    case "pending":
      return "Sincronizando con Google Calendar";
    case "synced":
      return "Sincronizada con Google Calendar";
    case "error":
      return appointment.calendarSyncErrorCode === "not_connected"
        ? "Sin sincronizar: Google Calendar perdió el permiso. Tu atención sigue reservada"
        : "Sin sincronizar por ahora: se volverá a intentar. Tu atención sigue reservada";
    default:
      return null;
  }
}

export function StudentAppointmentsSection({
  accompanimentId,
  calendarStatus,
  readOnly = false,
}: {
  accompanimentId: string;
  calendarStatus?: CalendarCallbackStatus;
  readOnly?: boolean;
}) {
  const appointments = useOwnAccompanimentAppointments(accompanimentId);
  const connection = useCalendarConnection();
  const addToCalendar = useAddAppointmentToGoogleCalendar();
  const getCalendarFile = useAppointmentCalendarFile();

  const [pendingId, setPendingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectionNotice, setConnectionNotice] = useState<Notice | null>(null);
  const [needsReconnect, setNeedsReconnect] = useState(false);
  const [callbackDismissed, setCallbackDismissed] = useState(false);
  const [notices, setNotices] = useState<Record<string, Notice>>({});
  const [fallbackIds, setFallbackIds] = useState<Record<string, true>>({});

  const returnNotice = useConfirmCalendarLinkOnReturn(readOnly ? undefined : calendarStatus);
  const callbackNotice: Notice | null =
    callbackDismissed || returnNotice === null
      ? null
      : { kind: returnNotice.tone === "alert" ? "error" : "success", text: returnNotice.text };
  // La sincronización automática también detecta que Google perdió el permiso,
  // aunque el vínculo guardado siga conectado (Google lo revocó por fuera).
  // Solo cuentan las atenciones que volver a vincular vuelve a sincronizar.
  const [now] = useState(() => Date.now());
  const syncLostAccess =
    appointments?.some(
      (appointment) =>
        isCalendarSyncCurrent(appointment, now) &&
        appointment.calendarSyncStatus === "error" &&
        appointment.calendarSyncErrorCode === "not_connected",
    ) === true;
  const visibleConnectionNotice = connectionNotice ?? callbackNotice;

  function setAppointmentNotice(appointmentId: string, notice: Notice) {
    setNotices((current) => ({ ...current, [appointmentId]: notice }));
  }

  async function handleConnect() {
    setConnecting(true);
    setConnectionNotice(null);
    setCallbackDismissed(true);
    if (!(await startCalendarLink())) {
      setConnectionNotice({
        kind: "error",
        text: "No pudimos conectar Google Calendar. Inténtalo de nuevo.",
      });
    }
    setConnecting(false);
  }

  async function handleDownload(appointmentId: string) {
    setDownloadingId(appointmentId);
    try {
      const file = await getCalendarFile(appointmentId);
      downloadCalendarFile(file);
      setAppointmentNotice(appointmentId, {
        kind: "success",
        text: "Descargamos el archivo .ics de esta atención.",
      });
    } catch {
      setAppointmentNotice(appointmentId, {
        kind: "error",
        text: "No pudimos descargar el archivo .ics. Inténtalo de nuevo.",
      });
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleAdd(appointment: OwnAppointmentSummary) {
    const appointmentId = appointment.appointmentId;
    const updating = appointment.calendarNeedsUpdate;
    setPendingId(appointmentId);
    try {
      const result = await addToCalendar({ appointmentId });
      if (result.status === "fallback") {
        setFallbackIds((current) => ({ ...current, [appointmentId]: true }));
        if (result.reason === "not_connected") {
          setNeedsReconnect(true);
          setConnectionNotice({
            kind: "error",
            text: "Google Calendar perdió el acceso. Vuelve a conectarlo para agregar tus atenciones.",
          });
          setAppointmentNotice(appointmentId, {
            kind: "info",
            text: updating
              ? "No pudimos actualizar la atención porque Google Calendar perdió el acceso. Vuelve a conectarlo o descarga el archivo .ics."
              : "No pudimos agregar la atención porque Google Calendar perdió el acceso. Vuelve a conectarlo o descarga el archivo .ics.",
          });
          return;
        }
        setAppointmentNotice(appointmentId, {
          kind: "info",
          text: updating
            ? "No pudimos actualizar la atención en Google Calendar. Puedes descargar el archivo .ics vigente."
            : "No pudimos agregar la atención a Google Calendar. Puedes descargar el archivo .ics de respaldo.",
        });
        return;
      }
      setAppointmentNotice(appointmentId, {
        kind: "success",
        text:
          result.status === "updated"
            ? "Actualizamos la atención en tu Google Calendar."
            : result.status === "already_created"
              ? "Esta atención ya estaba en tu Google Calendar."
              : "Agregamos la atención a tu Google Calendar.",
      });
    } catch {
      setAppointmentNotice(appointmentId, {
        kind: "error",
        text: updating
          ? "No pudimos actualizar la atención en Google Calendar. Inténtalo de nuevo o descarga el archivo .ics."
          : "No pudimos agregar la atención a Google Calendar. Inténtalo de nuevo o descarga el archivo .ics.",
      });
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section aria-labelledby="student-appointments-title" className="flex flex-col gap-4">
      <h2 id="student-appointments-title" className="text-2xl font-semibold text-primary">
        Atenciones
      </h2>
      <p className="text-base text-on-surface-variant">
        {readOnly
          ? "Este acompañamiento está cerrado: las atenciones se muestran en solo lectura, sin acciones de calendario."
          : "Puedes agregar cada atención programada a tu Google Calendar o descargar un archivo .ics para importarlo en el calendario que prefieras."}
      </p>

      {readOnly ? null : visibleConnectionNotice === null ? null : (
        <NoticeBox notice={visibleConnectionNotice} />
      )}

      {readOnly ? null : connection === undefined ? (
        <p role="status" className="text-sm text-on-surface-variant">
          Verificando la conexión con Google Calendar…
        </p>
      ) : needsReconnect || syncLostAccess ? (
        <ConnectionCard
          title="Google Calendar perdió el acceso."
          description="Vuelve a conectar tu cuenta para agregar atenciones. También puedes descargar el archivo .ics de las atenciones vigentes."
          actionLabel="Volver a conectar Google Calendar"
          connecting={connecting}
          onConnect={() => void handleConnect()}
        />
      ) : connection.connected ? (
        <p className="text-sm text-on-surface-variant">Google Calendar está conectado.</p>
      ) : (
        <ConnectionCard
          title="Google Calendar no está conectado."
          description="Conectar tu cuenta permite crear el evento automáticamente. Google pedirá permiso sobre los eventos de tu calendario; la app solo lo usa para crear esta atención y no lista ni sincroniza tu calendario. También puedes descargar el archivo .ics."
          actionLabel="Conectar Google Calendar"
          connecting={connecting}
          onConnect={() => void handleConnect()}
        />
      )}

      {appointments === undefined ? (
        <p role="status" className="text-base text-on-surface-variant">
          Cargando tus atenciones…
        </p>
      ) : appointments.length === 0 ? (
        <p className="text-base text-on-surface-variant">
          Aún no tienes atenciones registradas en este acompañamiento.
        </p>
      ) : (
        <ul className="flex list-none flex-col gap-4 p-0">
          {appointments.map((appointment) => (
            <AppointmentItem
              key={appointment.appointmentId}
              appointment={appointment}
              connected={connection?.connected === true && !needsReconnect && !syncLostAccess}
              readOnly={readOnly}
              syncText={readOnly ? null : calendarSyncText(appointment, now)}
              pending={pendingId === appointment.appointmentId}
              downloading={downloadingId === appointment.appointmentId}
              notice={notices[appointment.appointmentId]}
              fallbackAvailable={fallbackIds[appointment.appointmentId] === true}
              onAdd={() => void handleAdd(appointment)}
              onDownload={() => void handleDownload(appointment.appointmentId)}
            />
          ))}
        </ul>
      )}

      <p className="text-sm text-on-surface-variant">
        Si necesitas cambiar o cancelar una atención, usa los canales oficiales de CERETI.{" "}
        <Link to="/estudiante" className="underline">
          Volver al inicio
        </Link>
        .
      </p>
    </section>
  );
}

function AppointmentItem({
  appointment,
  connected,
  readOnly,
  syncText,
  pending,
  downloading,
  notice,
  fallbackAvailable,
  onAdd,
  onDownload,
}: {
  appointment: OwnAppointmentSummary;
  connected: boolean;
  readOnly: boolean;
  syncText: string | null;
  pending: boolean;
  downloading: boolean;
  notice?: Notice;
  fallbackAvailable: boolean;
  onAdd: () => void;
  onDownload: () => void;
}) {
  const actionable = isCalendarActionableStatus(appointment.status);
  const dateLabel = formatAppointmentDateTime(appointment.startAt, appointment.endAt);
  const statusTone = appointmentStatusToneClasses(appointment.status);

  return (
    <li
      className={`rounded-lg border border-border-low border-t-4 bg-surface-container-lowest p-6 ${statusTone.border}`}
    >
      <p className="mb-1 font-semibold text-on-surface">{dateLabel}</p>
      <p className="mb-3 text-sm text-on-surface-variant">
        {appointmentStatusLabel(appointment.status)} · {modalityLabel(appointment.modality)}
        {appointment.calendarAdded
          ? " · Agregada a Google Calendar"
          : appointment.calendarNeedsUpdate
            ? " · Evento de Google Calendar desactualizado"
            : ""}
      </p>
      {syncText === null ? null : (
        <p className="mb-3 text-sm text-on-surface-variant">{syncText}.</p>
      )}

      {notice === undefined ? null : <NoticeBox notice={notice} />}

      {readOnly ? null : actionable ? (
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onDownload}
            disabled={downloading}
            aria-busy={downloading}
            aria-label={`Descargar el archivo .ics de la atención del ${dateLabel}`}
            className="min-h-[44px] cursor-pointer rounded-[0.5rem] border border-primary px-4 py-2 font-semibold text-primary focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-60"
          >
            {downloading ? "Descargando…" : "Descargar .ics"}
          </button>

          {connected && appointment.calendarNeedsUpdate ? (
            <button
              type="button"
              onClick={onAdd}
              disabled={pending}
              aria-busy={pending}
              aria-label={`Actualizar en Google Calendar la atención del ${dateLabel}`}
              className="min-h-[44px] cursor-pointer rounded-[0.5rem] bg-primary px-4 py-2 font-semibold text-on-primary focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending ? "Actualizando…" : "Actualizar en Google Calendar"}
            </button>
          ) : connected && !appointment.calendarAdded ? (
            <button
              type="button"
              onClick={onAdd}
              disabled={pending}
              aria-busy={pending}
              aria-label={`Agregar a Google Calendar la atención del ${dateLabel}`}
              className="min-h-[44px] cursor-pointer rounded-[0.5rem] bg-primary px-4 py-2 font-semibold text-on-primary focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending ? "Agregando…" : "Agregar a Google Calendar"}
            </button>
          ) : null}

          {fallbackAvailable ? (
            <button
              type="button"
              onClick={onDownload}
              disabled={downloading}
              aria-busy={downloading}
              className="min-h-[44px] cursor-pointer rounded-[0.5rem] border border-primary px-4 py-2 font-semibold text-primary focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              {downloading ? "Descargando…" : "Descargar .ics de respaldo"}
            </button>
          ) : null}
        </div>
      ) : (
        <p className="mt-4 text-sm text-on-surface-variant">
          Solo las atenciones programadas o reagendadas se pueden agregar al calendario o descargar.
        </p>
      )}
    </li>
  );
}
