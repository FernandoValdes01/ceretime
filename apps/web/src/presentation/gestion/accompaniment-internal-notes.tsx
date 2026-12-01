import { useAction } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { UNAUTHORIZED_ERROR_CODE } from "../../../../../convex/domain/index.ts";
import { publicErrorOf } from "../../infrastructure/convex/public-error.ts";
import { DeniedState, EmptyState, ErrorState, LoadingState } from "../shared/view-states.tsx";

/**
 * Sección de notas internas del acompañamiento en solo lectura (TI2-176).
 *
 * Consume directamente la acción auditada en servidor
 * `api.presentation.accompaniments.getInternalNotes`, que persiste en
 * auditoría tanto la lectura permitida (`allowed`) como cualquier rechazo
 * (`denied`). Solo se monta en la vista `full` del Profesional asignado.
 */

const NOTES_PAGE_SIZE = 20;

interface InternalNoteItem {
  readonly _id: Id<"followUpNotes">;
  readonly accompanimentId: Id<"accompaniments">;
  readonly body: string;
}

type NotesLoadState =
  | {
      readonly key: string;
      readonly status: "loaded";
      readonly notes: ReadonlyArray<InternalNoteItem>;
    }
  | { readonly key: string; readonly status: "denied" }
  | { readonly key: string; readonly status: "error" };

export function AccompanimentInternalNotesSection({
  accompanimentId,
}: {
  readonly accompanimentId: Id<"accompaniments">;
}) {
  const fetchNotes = useAction(api.presentation.accompaniments.getInternalNotes);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<NotesLoadState | null>(null);
  const requestKey = `${accompanimentId}#${attempt}`;

  useEffect(() => {
    let cancelled = false;
    void fetchNotes({
      accompanimentId,
      paginationOpts: { numItems: NOTES_PAGE_SIZE, cursor: null },
    })
      .then((page) => {
        if (!cancelled) {
          setState({ key: requestKey, status: "loaded", notes: page.page });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const code = publicErrorOf(error)?.code;
          setState({
            key: requestKey,
            status: code === UNAUTHORIZED_ERROR_CODE ? "denied" : "error",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accompanimentId, fetchNotes, requestKey]);

  const isLoading = state === null || state.key !== requestKey;

  return (
    <section
      aria-labelledby="accompaniment-internal-notes-title"
      className="student-portal__section"
    >
      <div className="student-portal__section-head">
        <h2 id="accompaniment-internal-notes-title">Notas internas del acompañamiento</h2>
      </div>
      <p className="m-0 mb-3 text-sm text-on-surface-variant">
        Solo visibles para profesionales con asignación vigente. No se comparten con el estudiante
        ni con practicantes.
      </p>
      {isLoading ? (
        <LoadingState label="Cargando notas internas…" />
      ) : state.status === "denied" ? (
        <DeniedState title="No tienes acceso a las notas internas de este acompañamiento." />
      ) : state.status === "error" ? (
        <ErrorState
          message="No pudimos cargar las notas internas. Inténtalo de nuevo."
          onRetry={() => setAttempt((current) => current + 1)}
        />
      ) : state.notes.length === 0 ? (
        <EmptyState title="No hay notas internas registradas.">
          <p>Las notas internas asociadas a este acompañamiento aparecerán aquí.</p>
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {state.notes.map((note) => (
            <li
              key={note._id}
              className="rounded-lg border-2 border-dashed border-outline bg-surface-container-low p-4 text-base whitespace-pre-line text-on-surface"
            >
              {note.body}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
