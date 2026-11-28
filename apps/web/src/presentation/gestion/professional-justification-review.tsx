import { useEffect, useId, useRef, useState } from "react";
import type { JustificationDecision } from "../../../../../convex/domain/index.ts";
import type { AgendaAppointment } from "../../application/agenda/agenda-port.ts";
import { formatAppointmentInstant } from "../estudiante/agenda-labels.ts";
import { PRIMARY_BUTTON_CLASS } from "../estudiante/student-page-classes.ts";
import {
  justificationSituationOf,
  type JustificationSituation,
} from "../estudiante/student-appointment-changes.ts";
import { formatCivilDateWithYear } from "../shared/date-format.ts";
import { ACCESS_DENIED_MESSAGE } from "../shared/view-states.tsx";
import { getAgendaPort } from "./professional-agenda-data.ts";
import {
  GESTION_HINT,
  GESTION_LABEL,
  GESTION_TEXTAREA_CLASS,
  GESTION_TEXTAREA_ERROR_CLASS,
} from "./gestion-form-classes.ts";

/**
 * Revisión de la justificación de una inasistencia (TI2-119, TI2-155, TI2-164).
 *
 * Usa la misma situación que ve el Estudiante (`justificationSituationOf`), así
 * el plazo, la recepción y la revisión se leen igual en las dos vistas. Con una
 * entrega pendiente, el Profesional la acepta o la rechaza; rechazar exige una
 * explicación que el Estudiante verá. Sin entrega y con el plazo vencido, la
 * misma operación cierra la inasistencia como no justificada. El Backend vuelve
 * a decidir plazo, estado y autorización.
 */

const EXPLANATION_MAX_LENGTH = 1000;
const EXPLANATION_REQUIRED_MESSAGE = "Explica al estudiante por qué se rechaza la justificación.";
const DECISION_REQUIRED_MESSAGE = "Elige si aceptas o rechazas la justificación.";
const REVIEW_FALLBACK = "No pudimos registrar la revisión. Inténtalo de nuevo.";

const REVIEW_LABELS: Record<string, string> = {
  pending: "Pendiente de tu revisión",
  accepted: "Aceptada",
  rejected: "Rechazada",
};

export function JustificationReviewSection({
  appointment,
  nowMs,
  onReviewed,
}: {
  appointment: AgendaAppointment;
  nowMs: number;
  onReviewed: () => void;
}) {
  const situation = justificationSituationOf(appointment, nowMs);
  // La confirmación vive en la sección: al registrar la revisión el formulario
  // se desmonta y el foco se perdería; este aviso lo recibe con `role="status"`.
  const [reviewedId, setReviewedId] = useState<string | null>(null);
  const confirmationRef = useRef<HTMLParagraphElement>(null);
  const reviewed = reviewedId === appointment.id;

  useEffect(() => {
    if (reviewed) {
      confirmationRef.current?.focus();
    }
  }, [reviewed]);

  if (situation.kind === "none") {
    return null;
  }
  return (
    <section aria-labelledby="justification-review-title" className="student-portal__section">
      <div className="student-portal__section-head">
        <h2 id="justification-review-title">Justificación de la inasistencia</h2>
      </div>
      {reviewed ? (
        <p ref={confirmationRef} tabIndex={-1} role="status">
          Revisión registrada. El estudiante verá tu decisión.
        </p>
      ) : null}
      <JustificationReviewBody
        appointment={appointment}
        situation={situation}
        reviewed={reviewed}
        onReviewed={() => {
          setReviewedId(appointment.id);
          onReviewed();
        }}
      />
    </section>
  );
}

function JustificationReviewBody({
  appointment,
  situation,
  reviewed,
  onReviewed,
}: {
  appointment: AgendaAppointment;
  situation: Exclude<JustificationSituation, { kind: "none" }>;
  reviewed: boolean;
  onReviewed: () => void;
}) {
  if (situation.kind === "closed") {
    return <p className="m-0">La inasistencia se cerró sin una justificación entregada.</p>;
  }

  const deadline = (
    <p className="m-0">
      Plazo del estudiante: hasta el {formatCivilDateWithYear(situation.deadlineDate)}, inclusive
      (cinco días hábiles).
    </p>
  );

  if (situation.kind === "open") {
    return (
      <>
        {deadline}
        <p className="m-0">
          El estudiante todavía no entrega la justificación. Podrás revisarla cuando la envíe.
        </p>
      </>
    );
  }

  if (situation.kind === "expired") {
    return (
      <>
        {deadline}
        <p className="m-0">El plazo venció sin una entrega.</p>
        {reviewed ? null : (
          <ReviewForm appointmentId={appointment.id} mode="close_expired" onReviewed={onReviewed} />
        )}
      </>
    );
  }

  return (
    <>
      {deadline}
      <dl className="m-0 mt-4 grid gap-3">
        <ReviewRow label="Recepción">
          Recibida el {formatAppointmentInstant(situation.submittedAt)}
        </ReviewRow>
        {appointment.justificationExplanation === undefined ? null : (
          <ReviewRow label="Explicación del estudiante">
            {appointment.justificationExplanation}
          </ReviewRow>
        )}
        <ReviewRow label="Respaldo">
          {situation.supportingDocumentReceived
            ? "El estudiante informa que lo entregó por un canal oficial de CERETI."
            : "El estudiante no informó un respaldo."}
          {situation.supportingDocumentReceived && situation.review === "pending"
            ? " Compruébalo antes de aceptar."
            : null}
        </ReviewRow>
        <ReviewRow label="Estado de la revisión">
          {REVIEW_LABELS[situation.review] ?? situation.review}
        </ReviewRow>
        {situation.review === "rejected" && situation.reviewExplanation !== undefined ? (
          <ReviewRow label="Explicación del rechazo">{situation.reviewExplanation}</ReviewRow>
        ) : null}
      </dl>
      {situation.review === "pending" && !reviewed ? (
        <ReviewForm appointmentId={appointment.id} mode="decide" onReviewed={onReviewed} />
      ) : null}
    </>
  );
}

function ReviewRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm font-semibold text-on-surface">{label}</dt>
      <dd className="m-0 text-base text-on-surface">{children}</dd>
    </div>
  );
}

type ReviewFailure = { readonly status: "denied" } | { readonly status: "error"; message: string };

/**
 * Formulario de la revisión. `decide` acepta o rechaza una entrega pendiente;
 * `close_expired` solo cierra como no justificada una inasistencia sin entrega
 * con el plazo vencido, sin explicación porque no hay entrega que responder.
 */
function ReviewForm({
  appointmentId,
  mode,
  onReviewed,
}: {
  appointmentId: string;
  mode: "decide" | "close_expired";
  onReviewed: () => void;
}) {
  const [decision, setDecision] = useState<JustificationDecision | "">(
    mode === "close_expired" ? "rejected" : "",
  );
  const [explanation, setExplanation] = useState("");
  const [fieldError, setFieldError] = useState<"decision" | "explanation" | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ReviewFailure | null>(null);
  const explanationRef = useRef<HTMLTextAreaElement>(null);
  const decisionRef = useRef<HTMLInputElement>(null);
  const failureRef = useRef<HTMLParagraphElement>(null);
  const ids = useId();
  const explanationId = `${ids}-explanation`;
  const hintId = `${ids}-hint`;
  const errorId = `${ids}-error`;
  const decisionErrorId = `${ids}-decision-error`;

  useEffect(() => {
    if (failure !== null) {
      failureRef.current?.focus();
    }
  }, [failure]);

  const explanationRequired = mode === "decide" && decision === "rejected";
  const trimmed = explanation.trim();

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) {
      return;
    }
    if (decision === "") {
      setFieldError("decision");
      decisionRef.current?.focus();
      return;
    }
    if (explanationRequired && trimmed === "") {
      setFieldError("explanation");
      explanationRef.current?.focus();
      return;
    }
    setFieldError(null);
    setFailure(null);
    setPending(true);
    try {
      const result = await getAgendaPort().reviewAppointmentJustification({
        appointmentId,
        review: decision,
        ...(explanationRequired ? { explanation: trimmed } : {}),
      });
      if (result.status === "reviewed") {
        onReviewed();
      } else if (result.status === "denied") {
        setFailure({ status: "denied" });
      } else {
        setFailure({ status: "error", message: result.error.message });
      }
    } catch {
      setFailure({ status: "error", message: REVIEW_FALLBACK });
    } finally {
      setPending(false);
    }
  }

  const failureMessage =
    failure === null
      ? null
      : failure.status === "denied"
        ? ACCESS_DENIED_MESSAGE
        : `${failure.message} Lo que escribiste se conserva.`;

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-4 flex flex-col gap-4">
      {mode === "decide" ? (
        <fieldset
          className="m-0 flex flex-col gap-2 border-0 p-0"
          aria-describedby={fieldError === "decision" ? decisionErrorId : undefined}
        >
          <legend className={GESTION_LABEL}>Decisión</legend>
          {(
            [
              ["accepted", "Aceptar la justificación"],
              ["rejected", "Rechazar la justificación"],
            ] as const
          ).map(([value, label], index) => (
            <label key={value} className="flex min-h-[44px] items-center gap-3">
              <input
                ref={index === 0 ? decisionRef : undefined}
                type="radio"
                name={`${ids}-decision`}
                className="size-5"
                value={value}
                checked={decision === value}
                disabled={pending}
                onChange={() => {
                  setDecision(value);
                  setFieldError(null);
                }}
              />
              <span>{label}</span>
            </label>
          ))}
          {fieldError === "decision" ? (
            <p id={decisionErrorId} role="alert" className="student-portal__error">
              {DECISION_REQUIRED_MESSAGE}
            </p>
          ) : null}
        </fieldset>
      ) : (
        <p className="m-0">
          Al cerrarla, la inasistencia queda sin justificar y el estudiante recibe el aviso.
        </p>
      )}
      {explanationRequired ? (
        <div>
          <label htmlFor={explanationId} className={GESTION_LABEL}>
            Explicación del rechazo (obligatoria)
          </label>
          <p id={hintId} className={GESTION_HINT}>
            El estudiante la verá en el detalle de su atención. No incluyas diagnósticos ni datos de
            salud.
          </p>
          <textarea
            ref={explanationRef}
            id={explanationId}
            rows={4}
            maxLength={EXPLANATION_MAX_LENGTH}
            value={explanation}
            required
            aria-invalid={fieldError === "explanation"}
            aria-describedby={fieldError === "explanation" ? `${hintId} ${errorId}` : hintId}
            disabled={pending}
            onChange={(event) => setExplanation(event.target.value)}
            className={
              fieldError === "explanation" ? GESTION_TEXTAREA_ERROR_CLASS : GESTION_TEXTAREA_CLASS
            }
          />
          {fieldError === "explanation" ? (
            <p id={errorId} role="alert" className="student-portal__error">
              {EXPLANATION_REQUIRED_MESSAGE}
            </p>
          ) : null}
        </div>
      ) : null}
      {failureMessage === null ? null : (
        <p ref={failureRef} tabIndex={-1} role="alert" className="student-portal__error">
          {failureMessage}
        </p>
      )}
      {/* `aria-disabled` y no `disabled`: el botón conserva el foco mientras se envía. */}
      <button
        type="submit"
        className={`${PRIMARY_BUTTON_CLASS} w-fit aria-disabled:cursor-not-allowed aria-disabled:opacity-60`}
        aria-disabled={pending}
        aria-busy={pending}
      >
        {pending
          ? "Registrando…"
          : mode === "close_expired"
            ? "Cerrar como inasistencia sin justificar"
            : "Registrar revisión"}
      </button>
    </form>
  );
}
