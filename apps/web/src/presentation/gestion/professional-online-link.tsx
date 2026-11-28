import { useEffect, useId, useRef, useState } from "react";
import {
  normalizeOnlineAccessLink,
  type OnlineAccessLinkRejectionCause,
} from "../../../../../convex/domain/index.ts";
import { PRIMARY_BUTTON_CLASS } from "../estudiante/student-page-classes.ts";
import { ACCESS_DENIED_MESSAGE, ErrorState, LoadingState } from "../shared/view-states.tsx";
import { getAgendaPort, useOnlineAccess } from "./professional-agenda-data.ts";
import {
  GESTION_FIELD_CLASS,
  GESTION_FIELD_ERROR_CLASS,
  GESTION_HINT,
  GESTION_LABEL,
  GESTION_FOCUS_VISIBLE,
} from "./gestion-form-classes.ts";

/**
 * Enlace de Google Meet de una atención en línea (TI2-142, TI2-164).
 *
 * Muestra si el enlace está pendiente o disponible y permite agregarlo o
 * reemplazarlo. Antes de enviar valida con `normalizeOnlineAccessLink`, la
 * misma regla del Backend (https, `meet.google.com` y código de reunión), para
 * mostrar la causa exacta; envía la forma canónica. El Backend vuelve a validar,
 * rechaza un enlace que ya usa otra atención con su mensaje público y avisa al
 * Estudiante.
 */

const LINK_REJECTION_MESSAGES: Record<OnlineAccessLinkRejectionCause, string> = {
  link_required: "Pega el enlace de Google Meet de esta atención.",
  link_too_long: "El enlace es demasiado largo. Copia solo el enlace de la reunión.",
  link_malformed: "El texto no es un enlace. Copia el enlace completo de la reunión.",
  link_not_https: "El enlace debe empezar con https://.",
  link_host_not_allowed: "El enlace debe ser de Google Meet (meet.google.com).",
  link_meeting_code_invalid:
    "Al enlace le falta el código de la reunión, que va después de meet.google.com/.",
};
const SAVE_FALLBACK = "No pudimos guardar el enlace. Inténtalo de nuevo.";

export function OnlineLinkSection({ appointmentId }: { appointmentId: string }) {
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState(false);
  const savedRef = useRef<HTMLParagraphElement>(null);
  const access = useOnlineAccess(appointmentId, attempt);

  // El aviso vive en la sección: al guardar se relee el acceso y el formulario
  // se vuelve a montar con el estado nuevo.
  useEffect(() => {
    if (saved) {
      savedRef.current?.focus();
    }
  }, [saved]);

  return (
    <section aria-labelledby="online-link-title" className="student-portal__section">
      <div className="student-portal__section-head">
        <h2 id="online-link-title">Enlace de Google Meet</h2>
      </div>
      {saved ? (
        <p ref={savedRef} tabIndex={-1} role="status">
          Enlace guardado. El estudiante recibirá el aviso de que ya puede entrar.
        </p>
      ) : null}
      {access === undefined ? (
        <LoadingState label="Cargando el acceso en línea…" />
      ) : access.status === "error" ? (
        <ErrorState
          message={access.message}
          retryLabel="Reintentar cargar el acceso"
          onRetry={() => setAttempt((value) => value + 1)}
        />
      ) : access.status === "denied" ? (
        <p className="m-0">{ACCESS_DENIED_MESSAGE}</p>
      ) : access.status === "not_applicable" ? (
        <p className="m-0">Esta atención no usa enlace en línea.</p>
      ) : (
        <>
          {access.status === "pending" ? (
            <p className="m-0 font-semibold">
              Enlace pendiente: el estudiante no puede entrar a la atención hasta que lo agregues.
            </p>
          ) : (
            <p className="m-0">
              Enlace vigente:{" "}
              <a
                href={access.link}
                target="_blank"
                rel="noopener noreferrer"
                className={`font-semibold break-all text-primary underline ${GESTION_FOCUS_VISIBLE}`}
              >
                {access.link}
                <span className="sr-only"> (se abre en una pestaña nueva)</span>
              </a>
            </p>
          )}
          <OnlineLinkForm
            appointmentId={appointmentId}
            replacing={access.status === "available"}
            onSaved={() => {
              setSaved(true);
              setAttempt((value) => value + 1);
            }}
            onEditing={() => setSaved(false)}
          />
        </>
      )}
    </section>
  );
}

function OnlineLinkForm({
  appointmentId,
  replacing,
  onSaved,
  onEditing,
}: {
  appointmentId: string;
  replacing: boolean;
  onSaved: () => void;
  onEditing: () => void;
}) {
  const [link, setLink] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const ids = useId();
  const inputId = `${ids}-link`;
  const hintId = `${ids}-hint`;
  const errorId = `${ids}-error`;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) {
      return;
    }
    onEditing();
    const normalized = normalizeOnlineAccessLink(link);
    if (normalized.status === "rejected") {
      setErrorMessage(LINK_REJECTION_MESSAGES[normalized.cause]);
      inputRef.current?.focus();
      return;
    }
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await getAgendaPort().setOnlineAccessLink({
        appointmentId,
        link: normalized.link,
      });
      if (result.status === "saved") {
        onSaved();
      } else {
        setErrorMessage(result.status === "denied" ? ACCESS_DENIED_MESSAGE : result.error.message);
        inputRef.current?.focus();
      }
    } catch {
      setErrorMessage(SAVE_FALLBACK);
      inputRef.current?.focus();
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-4 flex flex-col gap-4">
      <div>
        <label htmlFor={inputId} className={GESTION_LABEL}>
          {replacing ? "Nuevo enlace de la reunión" : "Enlace de la reunión"}
        </label>
        <p id={hintId} className={GESTION_HINT}>
          Usa un enlace institucional distinto para cada atención, como
          https://meet.google.com/abc-defg-hij.
        </p>
        <input
          ref={inputRef}
          id={inputId}
          type="url"
          inputMode="url"
          autoComplete="off"
          value={link}
          onChange={(event) => {
            setLink(event.target.value);
            setErrorMessage(null);
          }}
          aria-invalid={errorMessage !== null}
          aria-describedby={errorMessage === null ? hintId : `${hintId} ${errorId}`}
          disabled={pending}
          className={errorMessage === null ? GESTION_FIELD_CLASS : GESTION_FIELD_ERROR_CLASS}
        />
        {errorMessage === null ? null : (
          <p id={errorId} role="alert" className="student-portal__error">
            {errorMessage}
          </p>
        )}
      </div>
      <button
        type="submit"
        className={`${PRIMARY_BUTTON_CLASS} w-fit aria-disabled:cursor-not-allowed aria-disabled:opacity-60`}
        aria-disabled={pending}
        aria-busy={pending}
      >
        {pending ? "Guardando…" : replacing ? "Reemplazar enlace" : "Agregar enlace"}
      </button>
    </form>
  );
}
