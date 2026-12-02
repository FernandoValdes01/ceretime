import { useState } from "react";
import { downloadCalendarFile } from "../estudiante/calendar-download.ts";
import { SECONDARY_BUTTON_CLASS } from "../estudiante/student-page-classes.ts";
import { ACCESS_DENIED_MESSAGE } from "../shared/view-states.tsx";
import { getAgendaPort } from "./professional-agenda-data.ts";

/**
 * Archivo `.ics` de una atención vigente para el calendario del Profesional.
 *
 * Es la alternativa que no depende de Google Calendar: el archivo lleva solo un
 * título genérico y el horario, y cada participante lo agrega a su propio
 * calendario. El Backend decide si quien llama participa de la atención.
 */

type Notice = { readonly kind: "success" | "error"; readonly text: string };

const DOWNLOAD_FALLBACK = "No pudimos descargar el archivo .ics. Inténtalo de nuevo.";

export function CalendarFileSection({ appointmentId }: { appointmentId: string }) {
  const [downloading, setDownloading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  async function handleDownload() {
    setDownloading(true);
    setNotice(null);
    try {
      const result = await getAgendaPort().getAppointmentCalendarFile(appointmentId);
      if (result.status === "ok") {
        downloadCalendarFile(result.file);
        setNotice({ kind: "success", text: "Descargamos el archivo .ics de esta atención." });
      } else {
        setNotice({
          kind: "error",
          text: result.status === "denied" ? ACCESS_DENIED_MESSAGE : result.message,
        });
      }
    } catch {
      setNotice({ kind: "error", text: DOWNLOAD_FALLBACK });
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section aria-labelledby="calendar-file-title" className="student-portal__section">
      <div className="student-portal__section-head">
        <h2 id="calendar-file-title">Agregar a tu calendario</h2>
      </div>
      <p className="m-0">
        Descarga el archivo .ics para agregar esta atención a tu calendario. Solo incluye el horario
        y un título genérico.
      </p>
      <button
        type="button"
        className={SECONDARY_BUTTON_CLASS}
        disabled={downloading}
        onClick={() => void handleDownload()}
      >
        {downloading ? "Descargando…" : "Descargar .ics"}
      </button>
      {notice === null ? null : (
        <p className="m-0" role={notice.kind === "error" ? "alert" : "status"}>
          {notice.text}
        </p>
      )}
    </section>
  );
}
