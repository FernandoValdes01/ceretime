import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { PanelErrorBoundary } from "../shared/panel-error-boundary.tsx";
import "../routes/student-portal.css";
import {
  exceptionKindLabel,
  exceptionScopeLabel,
  formatSlotDuration,
  formatWindowRange,
  weekdayLabel,
  availabilityModalityLabel,
} from "./professional-availability-labels.ts";
import {
  EMPTY_BLOCK_FORM,
  EMPTY_EXCEPTION_FORM,
  getAgendaPort,
  toBlockFormState,
  toSaveBlockInput,
  useActiveSpaceOptions,
  toSaveExceptionInput,
  useProfessionalAvailability,
  validateBlockForm,
  validateExceptionForm,
  type BlockFormState,
  type ExceptionFormState,
} from "./professional-availability-data.ts";
import type {
  AvailabilityBlock,
  AvailabilityException,
} from "../../../../../convex/domain/index.ts";
import type {
  AvailabilityChangeResult,
  EditorAvailabilityException,
  SaveExceptionInput,
} from "../../application/agenda/agenda-port.ts";

/**
 * Clases Tailwind de las filas de gestión (TI2-91, migrado por TI2-130):
 * 44px de alto táctil mínimo, foco visible de 3px según DESIGN.md y
 * reflujo en ventanas estrechas (TI2-103). `flex-wrap` evita que la fila
 * imponga su ancho de contenido y `min-w-0` permite que la cuadrícula del
 * portal la contraiga sin desbordar la página.
 */
const GESTION_ROW = "flex flex-wrap items-center gap-2 min-h-[44px] min-w-0 px-3 py-2 text-inherit";
const GESTION_FOCUS_VISIBLE =
  "focus-visible:outline-[3px] focus-visible:outline-solid focus-visible:outline-focus-ring focus-visible:outline-offset-[2px]";

/**
 * Enlace de retorno: verde y subrayado como el de la agenda. El subrayado es
 * lo que lo distingue del texto normal, porque el color solo no alcanza a
 * separarlo con visión borrosa o bajo contraste. Mide lo que su contenido y
 * mantiene 44px de alto táctil mínimo.
 */
const GESTION_BACK_LINK = `flex min-h-[44px] w-fit items-center gap-1 rounded-[0.5rem] text-base font-semibold text-primary underline ${GESTION_FOCUS_VISIBLE}`;

/**
 * Campos de gestión (TI2-103): alto táctil mínimo de 44px, ancho fluido y
 * `min-w-0` para que la cuadrícula estrecha los contraiga, con el mismo
 * foco visible de las filas. Según DESIGN.md llevan borde de 1px para
 * reconocerse antes del foco; el error lo vuelve rojo además del mensaje. El
 * color va en una sola clase porque dos competirían en el mismo elemento.
 */
const GESTION_FIELD = `min-h-[44px] w-full min-w-0 box-border rounded-[0.5rem] border bg-surface-container-lowest px-3 py-2 text-base text-on-surface ${GESTION_FOCUS_VISIBLE}`;

function fieldClass(error: string | undefined): string {
  return `${GESTION_FIELD} ${error === undefined ? "border-outline" : "border-error"}`;
}

/** Formularios en columna con la etiqueta visible arriba de cada campo. */
const GESTION_FORM =
  "mt-4 flex flex-col gap-4 [&_label]:mb-2 [&_label]:block [&_label]:text-sm [&_label]:font-semibold";

const FOCUSABLE_IN_DIALOG =
  'select:not([disabled]), input:not([disabled]), textarea:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * Editor de bloques recurrentes y excepciones del Profesional
 * (TI2-103/TI2-125).
 *
 * Interfaz tipada con validación de formato, sin duplicar reglas del Backend.
 * Lee y guarda por el puerto común de agenda contra
 * `api.presentation.availability`; no escribe base de datos, no resuelve
 * compatibilidad ni autorización local y nunca envía identidad del cliente
 * como prueba de propiedad. El catálogo de espacios que se referencia sigue
 * siendo simulado hasta TI2-104. Crear es una acción aparte de consultar: los
 * botones del inicio abren cada formulario en un diálogo y al fondo de la
 * vista no queda ninguno desplegado.
 */
export function ProfessionalAvailabilityPage() {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section aria-labelledby="professional-availability-title">
      <h1 id="professional-availability-title" ref={headingRef} tabIndex={-1}>
        Disponibilidad
      </h1>
      <p>Gestiona tus bloques recurrentes y excepciones con el contrato vigente.</p>
      <p>
        <Link to="/profesional/solicitudes" className={GESTION_BACK_LINK}>
          <span aria-hidden="true">←</span> Volver a solicitudes
        </Link>
      </p>
      <PanelErrorBoundary subject="el editor de disponibilidad">
        <AvailabilityBody attempt={attempt} onRetry={() => setAttempt((value) => value + 1)} />
      </PanelErrorBoundary>
    </section>
  );
}

/** Diálogo abierto: crear, editar, desactivar un bloque o retirar una excepción. */
type OpenDialog =
  | { readonly kind: "newBlock" }
  | { readonly kind: "editBlock"; readonly block: AvailabilityBlock }
  | { readonly kind: "deactivateBlock"; readonly block: AvailabilityBlock }
  | { readonly kind: "newException" }
  | { readonly kind: "removeException"; readonly exception: EditorAvailabilityException };

/** Qué confirmó el Backend, para anunciarlo tras cerrar el diálogo. */
type SavedConfirmation =
  | { readonly kind: "blockCreated"; readonly id: string }
  | { readonly kind: "blockUpdated" }
  | { readonly kind: "blockDeactivated" }
  | { readonly kind: "exceptionCreated"; readonly exception: SaveExceptionInput }
  | { readonly kind: "exceptionRemoved" };

const CONFIRMATION_TITLES: Record<SavedConfirmation["kind"], string> = {
  blockCreated: "Bloque guardado",
  blockUpdated: "Bloque actualizado",
  blockDeactivated: "Bloque desactivado",
  exceptionCreated: "Excepción guardada",
  exceptionRemoved: "Excepción retirada",
};

/**
 * Listado y acciones del editor (TI2-103, TI4-70).
 *
 * El listado siempre viene del Backend: después de cada escritura se vuelve a
 * leer, sin copias locales que oculten lo que quedó guardado. El guardado se
 * confirma con la respuesta de la mutación; si la relectura falla, se conserva
 * el último listado con un aviso propio y «Actualizar» solo vuelve a leer,
 * nunca repite la escritura.
 */
function AvailabilityBody({ attempt, onRetry }: { attempt: number; onRetry: () => void }) {
  const [refresh, setRefresh] = useState(0);
  const { current: result, lastLoaded } = useProfessionalAvailability(attempt + refresh);
  const spaceLabels = useSpaceLabelLookup();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [confirmation, setConfirmation] = useState<SavedConfirmation | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const confirmationRef = useRef<HTMLHeadingElement>(null);

  // Al cerrar, el foco va a la confirmación si se guardó y, si se canceló, al
  // control que abrió el diálogo. Se resuelve tras el commit porque hasta
  // entonces ni la confirmación existe ni el diálogo soltó el foco.
  const previousDialog = useRef<OpenDialog | null>(null);
  useEffect(() => {
    const closed = previousDialog.current;
    previousDialog.current = dialog;
    if (dialog !== null || closed === null) {
      return;
    }
    if (confirmationRef.current !== null) {
      confirmationRef.current.focus();
    } else {
      returnFocus.current?.focus();
    }
  }, [dialog]);

  function open(next: OpenDialog, trigger: HTMLElement) {
    returnFocus.current = trigger;
    setConfirmation(null);
    setDialog(next);
  }

  function saved(next: SavedConfirmation) {
    setConfirmation(next);
    setDialog(null);
    setRefresh((value) => value + 1);
  }

  const loaded =
    result !== undefined && (result.status === "ok" || result.status === "empty")
      ? result
      : lastLoaded;
  const refreshFailed = loaded !== null && result?.status === "error";

  if (loaded === null) {
    if (result === undefined) {
      return (
        <p role="status" className="student-portal__loading">
          Cargando la disponibilidad…
        </p>
      );
    }
    if (result.status === "denied") {
      return (
        <p role="alert" className="student-portal__error">
          No autorizado. Pide acceso por el canal oficial si corresponde.
        </p>
      );
    }
    return (
      <div>
        <p role="alert" className="student-portal__error">
          No pudimos cargar la disponibilidad. Inténtalo de nuevo.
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
      </div>
    );
  }

  const blocks = loaded.status === "ok" ? loaded.blocks : [];
  const exceptions = loaded.status === "ok" ? loaded.exceptions : [];

  return (
    <>
      <div className="mt-4 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap">
        <button
          type="button"
          className="student-portal__btn student-portal__btn--primary"
          onClick={(event) => open({ kind: "newBlock" }, event.currentTarget)}
        >
          Nuevo bloque
        </button>
        <button
          type="button"
          className="student-portal__btn student-portal__btn--primary"
          onClick={(event) => open({ kind: "newException" }, event.currentTarget)}
        >
          Nueva excepción
        </button>
      </div>
      {confirmation !== null ? (
        <div className="student-portal__empty student-portal__empty--green" role="status">
          <h2 ref={confirmationRef} tabIndex={-1}>
            {CONFIRMATION_TITLES[confirmation.kind]}
          </h2>
          {confirmation.kind === "blockCreated" ? (
            <p>Código {confirmation.id}. Guardado confirmado por el Backend.</p>
          ) : confirmation.kind === "exceptionCreated" ? (
            <>
              <ExceptionDetails
                exception={confirmation.exception}
                blocks={blocks}
                spaceLabel={spaceLabels}
              />
              <p>Guardado confirmado por el Backend.</p>
            </>
          ) : (
            <p>Cambio confirmado por el Backend.</p>
          )}
        </div>
      ) : null}
      {refreshFailed ? (
        <div role="alert" className="student-portal__empty">
          <p className="student-portal__empty-title">No pudimos actualizar la lista.</p>
          <p>
            Lo que guardaste quedó registrado. La lista puede no mostrar el último cambio hasta que
            la actualices.
          </p>
          <div className="student-portal__cta">
            <button
              type="button"
              className="student-portal__btn student-portal__btn--primary"
              onClick={() => setRefresh((value) => value + 1)}
            >
              Actualizar
            </button>
          </div>
        </div>
      ) : null}
      {loaded.status === "empty" ? (
        <div className="student-portal__empty">
          <p className="student-portal__empty-title">Sin bloques ni excepciones.</p>
          <p>Cuando registres un bloque recurrente, aparecerá aquí.</p>
        </div>
      ) : null}
      <section aria-labelledby="availability-blocks-title" className="student-portal__section">
        <div className="student-portal__section-head">
          <h2 id="availability-blocks-title">Bloques recurrentes</h2>
        </div>
        {blocks.length === 0 ? (
          <p>No hay bloques vigentes.</p>
        ) : (
          <ul className="student-portal__list">
            {blocks.map((block) => (
              <li key={block.id} className="student-portal__item">
                <span className={GESTION_ROW}>
                  <span>{weekdayLabel(block.weekday)}</span>
                  <span>{formatWindowRange(block.startMinute, block.endMinute)}</span>
                  <span>{availabilityModalityLabel(block.modality)}</span>
                  {block.spaceId === undefined ? null : <span>{spaceLabels(block.spaceId)}</span>}
                </span>
                <span className="flex flex-wrap gap-2 px-3 pb-2">
                  <button
                    type="button"
                    className="student-portal__btn student-portal__btn--ghost"
                    aria-label={`Editar el bloque del ${blockOptionLabel(block)}`}
                    onClick={(event) => open({ kind: "editBlock", block }, event.currentTarget)}
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    className="student-portal__btn student-portal__btn--ghost"
                    aria-label={`Desactivar el bloque del ${blockOptionLabel(block)}`}
                    onClick={(event) =>
                      open({ kind: "deactivateBlock", block }, event.currentTarget)
                    }
                  >
                    Desactivar
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="availability-exceptions-title" className="student-portal__section">
        <div className="student-portal__section-head">
          <h2 id="availability-exceptions-title">Excepciones</h2>
        </div>
        {exceptions.length === 0 ? (
          <p>No hay excepciones registradas.</p>
        ) : (
          <ul className="student-portal__list">
            {exceptions.map((exception) => (
              <li key={exception.id} className="student-portal__item">
                <ExceptionDetails exception={exception} blocks={blocks} spaceLabel={spaceLabels} />
                <span className="flex flex-wrap gap-2 px-3 pb-2">
                  <button
                    type="button"
                    className="student-portal__btn student-portal__btn--ghost"
                    aria-label={`Retirar la excepción del ${exception.date}`}
                    onClick={(event) =>
                      open({ kind: "removeException", exception }, event.currentTarget)
                    }
                  >
                    Retirar
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {dialog?.kind === "newBlock" || dialog?.kind === "editBlock" ? (
        <BlockFormDialog
          block={dialog.kind === "editBlock" ? dialog.block : undefined}
          onCancel={() => setDialog(null)}
          onSaved={saved}
        />
      ) : null}
      {dialog?.kind === "newException" ? (
        <ExceptionFormDialog
          blocks={blocks}
          onCancel={() => setDialog(null)}
          onSaved={(exception) => saved({ kind: "exceptionCreated", exception })}
        />
      ) : null}
      {dialog?.kind === "deactivateBlock" ? (
        <ConfirmChangeDialog
          titleId="deactivate-block-title"
          title="Desactivar bloque"
          description={`El bloque del ${blockOptionLabel(dialog.block)} deja de ofrecer cupos nuevos. Las atenciones ya reservadas no cambian. Por ahora no se puede volver a activar desde esta pantalla.`}
          confirmLabel="Desactivar bloque"
          run={() => getAgendaPort().setBlockActive({ blockId: dialog.block.id, isActive: false })}
          onCancel={() => setDialog(null)}
          onDone={() => saved({ kind: "blockDeactivated" })}
        />
      ) : null}
      {dialog?.kind === "removeException" ? (
        <ConfirmChangeDialog
          titleId="remove-exception-title"
          title="Retirar excepción"
          description={`La excepción del ${dialog.exception.date} deja de aplicarse y ese día vuelve a seguir tus bloques recurrentes.`}
          confirmLabel="Retirar excepción"
          run={() => getAgendaPort().removeException({ exceptionId: dialog.exception.id })}
          onCancel={() => setDialog(null)}
          onDone={() => saved({ kind: "exceptionRemoved" })}
        />
      ) : null}
    </>
  );
}

/**
 * Detalle visible de una excepción (TI2-103): fecha, clase y alcance de la
 * cancelación (día completo o bloque concreto) o ventanas del agregado con
 * horario, duración, modalidad y sala. El bloque y la sala se nombran, no se
 * muestran sus identificadores (TI4-70).
 */
function ExceptionDetails({
  exception,
  blocks,
  spaceLabel,
}: {
  exception: Pick<AvailabilityException, "date" | "kind" | "blockId" | "windows">;
  blocks: ReadonlyArray<AvailabilityBlock>;
  spaceLabel: (spaceId: string) => string;
}) {
  const block =
    exception.blockId === undefined
      ? undefined
      : blocks.find((candidate) => candidate.id === exception.blockId);
  const scope =
    exception.kind === "cancelled" && exception.blockId !== undefined
      ? block === undefined
        ? "Un bloque que ya no está vigente"
        : `Bloque del ${blockOptionLabel(block)}`
      : exceptionScopeLabel(exception);
  return (
    <div>
      <span className={GESTION_ROW}>
        <span>{exception.date}</span>
        <span>{exceptionKindLabel(exception.kind)}</span>
        <span>{scope}</span>
      </span>
      {exception.kind === "added" ? (
        <ul className="student-portal__list">
          {(exception.windows ?? []).map((window, windowIndex) => (
            <li key={windowIndex} className="student-portal__item-meta">
              {formatWindowRange(window.startMinute, window.endMinute)} ·{" "}
              {formatSlotDuration(window.slotMinutes)} ·{" "}
              {availabilityModalityLabel(window.modality)}
              {window.spaceId === undefined ? null : <> · {spaceLabel(window.spaceId)}</>}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * Nombre de una sala por su identificador, con el catálogo vigente. Una sala
 * que ya no está vigente no figura en el catálogo y se dice así, sin mostrar
 * el identificador.
 */
function useSpaceLabelLookup(): (spaceId: string) => string {
  const spaces = useActiveSpaceOptions();
  const labels = new Map(
    (spaces?.status === "ok" ? spaces.options : []).map((option) => [option.id, option.label]),
  );
  return (spaceId) =>
    labels.get(spaceId) ?? (spaces === undefined ? "Sala" : "Sala que ya no está vigente");
}

/**
 * Confirmación de un cambio sin formulario (desactivar o retirar): dice qué
 * pasará, ejecuta el cambio una sola vez y muestra el rechazo sin cerrar.
 */
function ConfirmChangeDialog({
  titleId,
  title,
  description,
  confirmLabel,
  run,
  onCancel,
  onDone,
}: {
  titleId: string;
  title: string;
  description: string;
  confirmLabel: string;
  run: () => Promise<AvailabilityChangeResult>;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) {
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const result = await run();
      if (result.status === "saved") {
        onDone();
        return;
      }
      setFailure(
        result.status === "denied"
          ? "No autorizado. Pide acceso por el canal oficial si corresponde."
          : result.error.message,
      );
    } catch {
      setFailure("No pudimos guardar el cambio. Inténtalo de nuevo.");
    }
    setPending(false);
  }

  return (
    <FormDialog titleId={titleId} title={title} onClose={pending ? ignoreClose : onCancel}>
      <form className={GESTION_FORM} onSubmit={handleSubmit} noValidate>
        <p>{description}</p>
        {failure !== null ? (
          <p role="alert" className="student-portal__error">
            {failure}
          </p>
        ) : null}
        <FormDialogActions pending={pending} saveLabel={confirmLabel} onCancel={onCancel} />
      </form>
    </FormDialog>
  );
}

/**
 * Diálogo modal de un formulario (mismo patrón que el de TI2-92): al abrir
 * enfoca el primer campo, Tab no sale del diálogo y Escape cierra. Escucha en
 * el documento porque deshabilitar el botón mientras se guarda suelta el foco
 * y el teclado debe seguir funcionando. En pantalla estrecha el contenido
 * desplaza dentro del diálogo, sin desbordar la página.
 */
function FormDialog({
  titleId,
  title,
  onClose,
  children,
}: {
  titleId: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE_IN_DIALOG)?.focus();
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      const dialog = dialogRef.current;
      if (event.key !== "Tab" || dialog === null) {
        return;
      }
      const targets = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_IN_DIALOG));
      if (targets.length === 0) {
        return;
      }
      const first = targets[0];
      const last = targets[targets.length - 1];
      const active = document.activeElement;
      if (!dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        ref={dialogRef}
        className="box-border max-h-full w-full max-w-lg overflow-y-auto rounded-lg border border-(--ct-line) bg-(--ct-card) p-6 text-left shadow-[0_10px_25px_-5px_rgb(0_0_0/0.1),0_8px_10px_-6px_rgb(0_0_0/0.1)]"
      >
        <h2 id={titleId}>{title}</h2>
        <p>Se guarda en el Backend.</p>
        {children}
      </div>
    </div>
  );
}

/**
 * Selector de sala de una ventana presencial (TI4-70): ofrece solo las salas
 * vigentes del catálogo de Administración, con su nombre, en vez de pedir un
 * identificador escrito a mano.
 */
function SpaceSelect({
  id,
  value,
  error,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  error: string | undefined;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const spaces = useActiveSpaceOptions();
  const errorId = `${id}-error`;
  const statusId = `${id}-status`;
  const options = spaces?.status === "ok" ? spaces.options : [];
  const statusText =
    spaces === undefined
      ? "Cargando las salas…"
      : spaces.status === "empty"
        ? "No hay salas vigentes. Pide a Administración que registre una."
        : spaces.status === "unavailable"
          ? "No pudimos cargar las salas. Cierra el formulario e inténtalo de nuevo."
          : null;
  const describedBy = [statusText === null ? null : statusId, error === undefined ? null : errorId]
    .filter((part) => part !== null)
    .join(" ");
  return (
    <div>
      <label htmlFor={id}>Sala</label>
      <select
        className={fieldClass(error)}
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error !== undefined}
        aria-describedby={describedBy === "" ? undefined : describedBy}
        disabled={disabled || options.length === 0}
      >
        <option value="">Elige una sala</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      {statusText === null ? null : (
        <p id={statusId} role="status" className="student-portal__item-meta">
          {statusText}
        </p>
      )}
      {error !== undefined ? (
        <p id={errorId} role="alert" className="student-portal__error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Nombre de un bloque propio en el selector de la cancelación puntual. */
function blockOptionLabel(block: AvailabilityBlock): string {
  return `${weekdayLabel(block.weekday)}, ${formatWindowRange(block.startMinute, block.endMinute)}, ${availabilityModalityLabel(block.modality).toLowerCase()}`;
}

/** Mientras se guarda, Escape no cierra: el resultado aún no se conoce. */
function ignoreClose() {}

/** Acciones del diálogo: cancelar vuelve al listado sin guardar. */
function FormDialogActions({
  pending,
  saveLabel,
  onCancel,
}: {
  pending: boolean;
  saveLabel: string;
  onCancel: () => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap justify-end gap-3">
      <button
        type="button"
        className="student-portal__btn student-portal__btn--ghost disabled:cursor-not-allowed disabled:opacity-60"
        onClick={onCancel}
        disabled={pending}
      >
        Cancelar
      </button>
      <button
        type="submit"
        className="student-portal__btn student-portal__btn--primary"
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? "Guardando…" : saveLabel}
      </button>
    </div>
  );
}

/** Lleva el foco al primer campo inválido para que el error quede a la vista. */
function useFocusFirstInvalid(fieldErrors: Record<string, string>) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (Object.keys(fieldErrors).length > 0) {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [fieldErrors]);
  return formRef;
}

function BlockFormDialog({
  block,
  onSaved,
  onCancel,
}: {
  /** Bloque que se edita; sin él, el diálogo crea uno nuevo. */
  block?: AvailabilityBlock;
  onSaved: (confirmation: SavedConfirmation) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<BlockFormState>(() =>
    block === undefined ? EMPTY_BLOCK_FORM : toBlockFormState(block),
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const formRef = useFocusFirstInvalid(fieldErrors);

  function setField<Key extends keyof BlockFormState>(key: Key, value: string) {
    // La sala solo aplica a la modalidad presencial: se descarta al cambiarla.
    setForm((prev) => ({
      ...prev,
      [key]: value,
      ...(key === "modality" && value !== "inPerson" ? { spaceId: "" } : {}),
    }));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const errors = validateBlockForm(form);
    setFieldErrors(errors);
    setSaveError(null);
    setDenied(false);
    if (Object.keys(errors).length > 0) {
      return;
    }
    setPending(true);
    try {
      const input = toSaveBlockInput(form);
      const result =
        block === undefined
          ? await getAgendaPort().saveBlock(input)
          : await getAgendaPort().updateBlock({ ...input, blockId: block.id });
      if (result.status === "saved") {
        onSaved(
          block === undefined && "blockId" in result
            ? { kind: "blockCreated", id: String(result.blockId) }
            : { kind: "blockUpdated" },
        );
      } else if (result.status === "denied") {
        setDenied(true);
      } else {
        setSaveError(result.error.message);
      }
    } catch {
      setSaveError("No pudimos guardar el bloque. Inténtalo de nuevo.");
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      titleId="block-form-title"
      title={block === undefined ? "Nuevo bloque recurrente" : "Editar bloque recurrente"}
      onClose={pending ? ignoreClose : onCancel}
    >
      <form ref={formRef} className={GESTION_FORM} onSubmit={handleSubmit} noValidate>
        <div>
          <label htmlFor="block-weekday">Día de la semana</label>
          <select
            className={fieldClass(fieldErrors.weekday)}
            id="block-weekday"
            value={form.weekday}
            onChange={(event) => setField("weekday", event.target.value)}
            aria-invalid={fieldErrors.weekday !== undefined}
            aria-describedby={fieldErrors.weekday !== undefined ? "block-weekday-error" : undefined}
            disabled={pending}
          >
            <option value="">Elige un día</option>
            <option value="0">Domingo</option>
            <option value="1">Lunes</option>
            <option value="2">Martes</option>
            <option value="3">Miércoles</option>
            <option value="4">Jueves</option>
            <option value="5">Viernes</option>
            <option value="6">Sábado</option>
          </select>
          {fieldErrors.weekday !== undefined ? (
            <p id="block-weekday-error" role="alert" className="student-portal__error">
              {fieldErrors.weekday}
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor="block-start">Inicio (HH:MM)</label>
          <input
            className={fieldClass(fieldErrors.startTime)}
            id="block-start"
            type="text"
            inputMode="numeric"
            placeholder="09:00"
            value={form.startTime}
            onChange={(event) => setField("startTime", event.target.value)}
            aria-invalid={fieldErrors.startTime !== undefined}
            aria-describedby={fieldErrors.startTime !== undefined ? "block-start-error" : undefined}
            disabled={pending}
          />
          {fieldErrors.startTime !== undefined ? (
            <p id="block-start-error" role="alert" className="student-portal__error">
              {fieldErrors.startTime}
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor="block-end">Término (HH:MM)</label>
          <input
            className={fieldClass(fieldErrors.endTime)}
            id="block-end"
            type="text"
            inputMode="numeric"
            placeholder="12:00"
            value={form.endTime}
            onChange={(event) => setField("endTime", event.target.value)}
            aria-invalid={fieldErrors.endTime !== undefined}
            aria-describedby={fieldErrors.endTime !== undefined ? "block-end-error" : undefined}
            disabled={pending}
          />
          {fieldErrors.endTime !== undefined ? (
            <p id="block-end-error" role="alert" className="student-portal__error">
              {fieldErrors.endTime}
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor="block-duration">Duración del cupo (minutos)</label>
          <input
            className={fieldClass(fieldErrors.slotMinutes)}
            id="block-duration"
            type="text"
            inputMode="numeric"
            placeholder="30"
            value={form.slotMinutes}
            onChange={(event) => setField("slotMinutes", event.target.value)}
            aria-invalid={fieldErrors.slotMinutes !== undefined}
            aria-describedby={
              fieldErrors.slotMinutes !== undefined ? "block-duration-error" : undefined
            }
            disabled={pending}
          />
          {fieldErrors.slotMinutes !== undefined ? (
            <p id="block-duration-error" role="alert" className="student-portal__error">
              {fieldErrors.slotMinutes}
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor="block-modality">Modalidad</label>
          <select
            className={fieldClass(fieldErrors.modality)}
            id="block-modality"
            value={form.modality}
            onChange={(event) => setField("modality", event.target.value)}
            aria-invalid={fieldErrors.modality !== undefined}
            aria-describedby={
              fieldErrors.modality !== undefined ? "block-modality-error" : undefined
            }
            disabled={pending}
          >
            <option value="">Elige modalidad</option>
            <option value="inPerson">Presencial</option>
            <option value="online">En línea</option>
          </select>
          {fieldErrors.modality !== undefined ? (
            <p id="block-modality-error" role="alert" className="student-portal__error">
              {fieldErrors.modality}
            </p>
          ) : null}
        </div>
        {form.modality === "inPerson" ? (
          <SpaceSelect
            id="block-space"
            value={form.spaceId}
            error={fieldErrors.spaceId}
            disabled={pending}
            onChange={(value) => setField("spaceId", value)}
          />
        ) : null}
        {denied ? (
          <p role="alert" className="student-portal__error">
            No autorizado. Pide acceso por el canal oficial si corresponde.
          </p>
        ) : null}
        {saveError !== null ? (
          <p role="alert" className="student-portal__error">
            {saveError}
          </p>
        ) : null}
        <FormDialogActions
          pending={pending}
          saveLabel={block === undefined ? "Guardar bloque" : "Guardar cambios"}
          onCancel={onCancel}
        />
      </form>
    </FormDialog>
  );
}

function ExceptionFormDialog({
  blocks,
  onSaved,
  onCancel,
}: {
  /** Bloques propios vigentes: la cancelación puntual elige uno de ellos. */
  blocks: ReadonlyArray<AvailabilityBlock>;
  onSaved: (exception: SaveExceptionInput) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<ExceptionFormState>(EMPTY_EXCEPTION_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const formRef = useFocusFirstInvalid(fieldErrors);

  function setField<Key extends keyof ExceptionFormState>(key: Key, value: string) {
    // El bloque solo aplica a la cancelación y la sala a la ventana presencial.
    setForm((prev) => ({
      ...prev,
      [key]: value,
      ...(key === "kind" && value !== "cancelled" ? { blockId: "" } : {}),
      ...(key === "modality" && value !== "inPerson" ? { spaceId: "" } : {}),
    }));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const errors = validateExceptionForm(form);
    setFieldErrors(errors);
    setSaveError(null);
    setDenied(false);
    if (Object.keys(errors).length > 0) {
      return;
    }
    setPending(true);
    try {
      const input = toSaveExceptionInput(form);
      const result = await getAgendaPort().saveException(input);
      if (result.status === "saved") {
        onSaved(input);
      } else if (result.status === "denied") {
        setDenied(true);
      } else {
        setSaveError(result.error.message);
      }
    } catch {
      setSaveError("No pudimos guardar la excepción. Inténtalo de nuevo.");
    } finally {
      setPending(false);
    }
  }

  const isAdded = form.kind === "added";

  return (
    <FormDialog
      titleId="exception-form-title"
      title="Nueva excepción"
      onClose={pending ? ignoreClose : onCancel}
    >
      <form ref={formRef} className={GESTION_FORM} onSubmit={handleSubmit} noValidate>
        <div>
          <label htmlFor="exception-date">Fecha (AAAA-MM-DD)</label>
          <input
            className={fieldClass(fieldErrors.date)}
            id="exception-date"
            type="text"
            inputMode="numeric"
            placeholder="2026-05-04"
            value={form.date}
            onChange={(event) => setField("date", event.target.value)}
            aria-invalid={fieldErrors.date !== undefined}
            aria-describedby={fieldErrors.date !== undefined ? "exception-date-error" : undefined}
            disabled={pending}
          />
          {fieldErrors.date !== undefined ? (
            <p id="exception-date-error" role="alert" className="student-portal__error">
              {fieldErrors.date}
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor="exception-kind">Clase</label>
          <select
            className={fieldClass(fieldErrors.kind)}
            id="exception-kind"
            value={form.kind}
            onChange={(event) => setField("kind", event.target.value)}
            aria-invalid={fieldErrors.kind !== undefined}
            aria-describedby={fieldErrors.kind !== undefined ? "exception-kind-error" : undefined}
            disabled={pending}
          >
            <option value="">Elige clase</option>
            <option value="cancelled">Cancelación</option>
            <option value="added">Agregado</option>
          </select>
          {fieldErrors.kind !== undefined ? (
            <p id="exception-kind-error" role="alert" className="student-portal__error">
              {fieldErrors.kind}
            </p>
          ) : null}
        </div>
        {form.kind === "cancelled" ? (
          <div>
            <label htmlFor="exception-block">Qué se cancela</label>
            <select
              className={fieldClass(fieldErrors.blockId)}
              id="exception-block"
              value={form.blockId}
              onChange={(event) => setField("blockId", event.target.value)}
              aria-invalid={fieldErrors.blockId !== undefined}
              aria-describedby={
                fieldErrors.blockId !== undefined ? "exception-block-error" : undefined
              }
              disabled={pending}
            >
              <option value="">Todo el día</option>
              {blocks.map((block) => (
                <option key={block.id} value={block.id}>
                  {blockOptionLabel(block)}
                </option>
              ))}
            </select>
            {fieldErrors.blockId !== undefined ? (
              <p id="exception-block-error" role="alert" className="student-portal__error">
                {fieldErrors.blockId}
              </p>
            ) : null}
          </div>
        ) : null}
        {isAdded ? (
          <>
            <div>
              <label htmlFor="exception-start">Inicio del agregado (HH:MM)</label>
              <input
                className={fieldClass(fieldErrors.startTime)}
                id="exception-start"
                type="text"
                inputMode="numeric"
                placeholder="10:00"
                value={form.startTime}
                onChange={(event) => setField("startTime", event.target.value)}
                aria-invalid={fieldErrors.startTime !== undefined}
                aria-describedby={
                  fieldErrors.startTime !== undefined ? "exception-start-error" : undefined
                }
                disabled={pending}
              />
              {fieldErrors.startTime !== undefined ? (
                <p id="exception-start-error" role="alert" className="student-portal__error">
                  {fieldErrors.startTime}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="exception-end">Término del agregado (HH:MM)</label>
              <input
                className={fieldClass(fieldErrors.endTime)}
                id="exception-end"
                type="text"
                inputMode="numeric"
                placeholder="11:00"
                value={form.endTime}
                onChange={(event) => setField("endTime", event.target.value)}
                aria-invalid={fieldErrors.endTime !== undefined}
                aria-describedby={
                  fieldErrors.endTime !== undefined ? "exception-end-error" : undefined
                }
                disabled={pending}
              />
              {fieldErrors.endTime !== undefined ? (
                <p id="exception-end-error" role="alert" className="student-portal__error">
                  {fieldErrors.endTime}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="exception-duration">Duración del cupo (minutos)</label>
              <input
                className={fieldClass(fieldErrors.slotMinutes)}
                id="exception-duration"
                type="text"
                inputMode="numeric"
                placeholder="30"
                value={form.slotMinutes}
                onChange={(event) => setField("slotMinutes", event.target.value)}
                aria-invalid={fieldErrors.slotMinutes !== undefined}
                aria-describedby={
                  fieldErrors.slotMinutes !== undefined ? "exception-duration-error" : undefined
                }
                disabled={pending}
              />
              {fieldErrors.slotMinutes !== undefined ? (
                <p id="exception-duration-error" role="alert" className="student-portal__error">
                  {fieldErrors.slotMinutes}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="exception-modality">Modalidad del agregado</label>
              <select
                className={fieldClass(fieldErrors.modality)}
                id="exception-modality"
                value={form.modality}
                onChange={(event) => setField("modality", event.target.value)}
                aria-invalid={fieldErrors.modality !== undefined}
                aria-describedby={
                  fieldErrors.modality !== undefined ? "exception-modality-error" : undefined
                }
                disabled={pending}
              >
                <option value="">Elige modalidad</option>
                <option value="inPerson">Presencial</option>
                <option value="online">En línea</option>
              </select>
              {fieldErrors.modality !== undefined ? (
                <p id="exception-modality-error" role="alert" className="student-portal__error">
                  {fieldErrors.modality}
                </p>
              ) : null}
            </div>
            {form.modality === "inPerson" ? (
              <SpaceSelect
                id="exception-space"
                value={form.spaceId}
                error={fieldErrors.spaceId}
                disabled={pending}
                onChange={(value) => setField("spaceId", value)}
              />
            ) : null}
          </>
        ) : null}
        {denied ? (
          <p role="alert" className="student-portal__error">
            No autorizado. Pide acceso por el canal oficial si corresponde.
          </p>
        ) : null}
        {saveError !== null ? (
          <p role="alert" className="student-portal__error">
            {saveError}
          </p>
        ) : null}
        <FormDialogActions pending={pending} saveLabel="Guardar excepción" onCancel={onCancel} />
      </form>
    </FormDialog>
  );
}
