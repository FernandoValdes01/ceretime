import { useEffect, useId, useRef, useState } from "react";
import {
  isValidPrivacyRetentionDays,
  PRIVACY_CONTROL_REFERENCE_MAX_LENGTH,
  PRIVACY_DATA_CATEGORY_VALUES,
  PRIVACY_RETENTION_DISPOSITION_VALUES,
  UNAUTHORIZED_ERROR_CODE,
  type PrivacyDataCategory,
  type PrivacyRetentionDisposition,
} from "../../../../../convex/domain/index.ts";
import { publicErrorOf } from "../../infrastructure/convex/public-error.ts";
import { isAuthorizationDenial } from "../shared/authorization-denial.ts";
import { PanelErrorBoundary } from "../shared/panel-error-boundary.tsx";
import { ACCESS_DENIED_MESSAGE, DeniedState, LoadingState } from "../shared/view-states.tsx";
import {
  FOCUS_CLASS,
  PAGE_CLASS,
  PAGE_TITLE_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  SECTION_TITLE_CLASS,
  fieldClass,
} from "../estudiante/student-page-classes.ts";
import {
  PRIVACY_DATA_CATEGORY_LABELS,
  PRIVACY_RETENTION_DISPOSITION_LABELS,
  useRetentionRules,
  useSaveRetentionRule,
  type RetentionRule,
} from "./admin-retention-data.ts";

/**
 * Política de conservación de datos del Administrador (ADR-0003).
 *
 * Muestra la regla registrada de cada categoría del inventario y permite
 * cambiarla: plazo en días (vacío mientras la UCT no lo apruebe), qué ocurre
 * al vencer y la referencia normativa. Valida con las mismas reglas del
 * Dominio antes de enviar; el Backend vuelve a validar y decide el permiso. El
 * prototipo no ejecuta la eliminación ni la anonimización.
 */

const DENIED_HINT = "Solo el responsable de privacidad configura la conservación.";
const SAVE_FALLBACK = "No pudimos guardar la regla. Inténtalo de nuevo.";

export function AdminRetentionPage() {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section aria-labelledby="admin-retention-title" className={PAGE_CLASS}>
      <div className="flex flex-col gap-2">
        <h1
          id="admin-retention-title"
          ref={headingRef}
          tabIndex={-1}
          className={`${PAGE_TITLE_CLASS} ${FOCUS_CLASS}`}
        >
          Conservación de datos
        </h1>
        <p className="m-0 text-base text-on-surface-variant">
          Define cuánto tiempo se conservan los datos de cada categoría y qué ocurre al vencer el
          plazo. Deja el plazo vacío mientras la UCT no lo apruebe. El prototipo no ejecuta la
          eliminación ni la anonimización de forma automática.
        </p>
      </div>
      <PanelErrorBoundary subject="la política de conservación" tone="admin">
        <RetentionRules />
      </PanelErrorBoundary>
    </section>
  );
}

function RetentionRules() {
  const [editing, setEditing] = useState<PrivacyDataCategory | null>(null);
  const [saved, setSaved] = useState<PrivacyDataCategory | null>(null);
  let rules: ReturnType<typeof useRetentionRules>;
  try {
    // Hook primero y en todos los renders: el try solo clasifica el error.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    rules = useRetentionRules();
  } catch (error) {
    if (isAuthorizationDenial(error)) return <DeniedState description={DENIED_HINT} />;
    throw error;
  }
  if (rules === undefined) return <LoadingState label="Cargando la política de conservación…" />;

  const byCategory = new Map(rules.map((rule) => [rule.category, rule]));

  return (
    <ul role="list" className="m-0 grid list-none gap-4 p-0">
      {PRIVACY_DATA_CATEGORY_VALUES.map((category) => (
        <li key={category}>
          <RetentionCategory
            category={category}
            rule={byCategory.get(category)}
            editing={editing === category}
            saved={saved === category}
            onEdit={() => {
              setSaved(null);
              setEditing(category);
            }}
            onClose={(wasSaved) => {
              setEditing(null);
              setSaved(wasSaved ? category : null);
            }}
          />
        </li>
      ))}
    </ul>
  );
}

function RetentionCategory({
  category,
  rule,
  editing,
  saved,
  onEdit,
  onClose,
}: {
  category: PrivacyDataCategory;
  rule: RetentionRule | undefined;
  editing: boolean;
  saved: boolean;
  onEdit: () => void;
  onClose: (saved: boolean) => void;
}) {
  const headingId = useId();
  const label = PRIVACY_DATA_CATEGORY_LABELS[category];

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-lg border border-border-low bg-surface-container-lowest p-4 text-left"
    >
      <h2 id={headingId} className={SECTION_TITLE_CLASS}>
        {label}
      </h2>
      {saved ? (
        <p role="status" className="m-0 font-semibold">
          Regla de {label.toLowerCase()} guardada.
        </p>
      ) : null}
      {editing ? (
        <RetentionRuleForm category={category} rule={rule} onClose={onClose} />
      ) : (
        <>
          <dl className="m-0 grid gap-2">
            <div>
              <dt className="text-sm font-semibold text-on-surface">Plazo</dt>
              <dd className="m-0">
                {rule?.retentionDays === undefined
                  ? "Sin plazo aprobado"
                  : `${rule.retentionDays} ${rule.retentionDays === 1 ? "día" : "días"}`}
              </dd>
            </div>
            <div>
              <dt className="text-sm font-semibold text-on-surface">Al vencer</dt>
              <dd className="m-0">
                {rule === undefined
                  ? "Sin regla registrada"
                  : PRIVACY_RETENTION_DISPOSITION_LABELS[rule.disposition]}
              </dd>
            </div>
            {rule?.legalBasisNote === undefined ? null : (
              <div>
                <dt className="text-sm font-semibold text-on-surface">Referencia normativa</dt>
                <dd className="m-0 wrap-anywhere">{rule.legalBasisNote}</dd>
              </div>
            )}
          </dl>
          <button
            type="button"
            className={`${SECONDARY_BUTTON_CLASS} w-fit`}
            aria-label={`Editar la regla de ${label.toLowerCase()}`}
            onClick={onEdit}
          >
            Editar regla
          </button>
        </>
      )}
    </section>
  );
}

type FieldIssue = { readonly field: "days" | "note" | "form"; readonly message: string };

function RetentionRuleForm({
  category,
  rule,
  onClose,
}: {
  category: PrivacyDataCategory;
  rule: RetentionRule | undefined;
  onClose: (saved: boolean) => void;
}) {
  const save = useSaveRetentionRule();
  const ids = useId();
  const daysId = `${ids}-days`;
  const noteId = `${ids}-note`;
  const [days, setDays] = useState(
    rule?.retentionDays === undefined ? "" : `${rule.retentionDays}`,
  );
  const [disposition, setDisposition] = useState<PrivacyRetentionDisposition>(
    rule?.disposition ?? "delete",
  );
  const [note, setNote] = useState(rule?.legalBasisNote ?? "");
  const [issue, setIssue] = useState<FieldIssue | null>(null);
  const [pending, setPending] = useState(false);
  const daysRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);

  // Al abrir la edición, el foco va al primer campo: el botón «Editar regla»
  // desaparece y el foco no debe caer en el documento.
  useEffect(() => {
    daysRef.current?.focus();
  }, []);

  async function handleSubmit() {
    const trimmedDays = days.trim();
    const retentionDays = trimmedDays === "" ? undefined : Number(trimmedDays);
    if (retentionDays !== undefined && !isValidPrivacyRetentionDays(retentionDays)) {
      setIssue({ field: "days", message: "Escribe un número entero de días mayor que cero." });
      daysRef.current?.focus();
      return;
    }
    const legalBasisNote = note.trim();
    if (legalBasisNote.length > PRIVACY_CONTROL_REFERENCE_MAX_LENGTH) {
      setIssue({
        field: "note",
        message: `La referencia no puede superar ${PRIVACY_CONTROL_REFERENCE_MAX_LENGTH} caracteres.`,
      });
      noteRef.current?.focus();
      return;
    }
    setIssue(null);
    setPending(true);
    try {
      await save({
        category,
        ...(retentionDays === undefined ? {} : { retentionDays }),
        disposition,
        ...(legalBasisNote === "" ? {} : { legalBasisNote }),
      });
      onClose(true);
    } catch (error) {
      setIssue({
        field: "form",
        message:
          publicErrorOf(error)?.code === UNAUTHORIZED_ERROR_CODE
            ? ACCESS_DENIED_MESSAGE
            : SAVE_FALLBACK,
      });
      setPending(false);
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void handleSubmit();
      }}
    >
      <div className="flex flex-col gap-2">
        <label htmlFor={daysId} className="text-base font-semibold text-on-surface">
          Plazo en días (opcional)
        </label>
        <input
          ref={daysRef}
          id={daysId}
          type="number"
          inputMode="numeric"
          min={1}
          className={`${fieldClass(issue?.field === "days")} max-w-40`}
          value={days}
          onChange={(event) => setDays(event.target.value)}
          aria-invalid={issue?.field === "days"}
          aria-describedby={issue?.field === "days" ? `${daysId}-error` : undefined}
          disabled={pending}
        />
        {issue?.field === "days" ? (
          <p id={`${daysId}-error`} role="alert" className="m-0 font-semibold text-error">
            {issue.message}
          </p>
        ) : null}
      </div>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1 p-0 text-base font-semibold text-on-surface">Al vencer</legend>
        {PRIVACY_RETENTION_DISPOSITION_VALUES.map((value) => (
          <label key={value} className="flex min-h-[44px] items-center gap-3">
            <input
              type="radio"
              name={`${ids}-disposition`}
              value={value}
              checked={disposition === value}
              onChange={() => setDisposition(value)}
              className="size-5"
              disabled={pending}
            />
            {PRIVACY_RETENTION_DISPOSITION_LABELS[value]}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-2">
        <label htmlFor={noteId} className="text-base font-semibold text-on-surface">
          Referencia normativa (opcional)
        </label>
        <input
          ref={noteRef}
          id={noteId}
          type="text"
          className={fieldClass(issue?.field === "note")}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          aria-invalid={issue?.field === "note"}
          aria-describedby={issue?.field === "note" ? `${noteId}-error` : undefined}
          disabled={pending}
        />
        {issue?.field === "note" ? (
          <p id={`${noteId}-error`} role="alert" className="m-0 font-semibold text-error">
            {issue.message}
          </p>
        ) : null}
      </div>
      {issue?.field === "form" ? (
        <p role="alert" className="m-0 font-semibold text-error">
          {issue.message}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          className={PRIMARY_BUTTON_CLASS}
          disabled={pending}
          aria-busy={pending}
        >
          {pending ? "Guardando…" : "Guardar regla"}
        </button>
        <button
          type="button"
          className={SECONDARY_BUTTON_CLASS}
          onClick={() => onClose(false)}
          disabled={pending}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
