import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AUDIT_ACTOR_ROLE_VALUES,
  AUDIT_CATEGORY_VALUES,
  AUDIT_FILTERS_INVALID_ERROR_CODE,
  AUDIT_MAX_PERIOD_DAYS,
  AUDIT_OUTCOME_VALUES,
  AUDIT_RESOURCE_TYPE_VALUES,
  UNAUTHORIZED_ERROR_CODE,
  type AuditActorRole,
  type AuditCategory,
  type AuditOutcome,
  type AuditResourceType,
} from "../../../../../convex/domain/index.ts";
import { publicErrorOf } from "../../infrastructure/convex/public-error.ts";
import { PanelErrorBoundary } from "../shared/panel-error-boundary.tsx";
import "../routes/student-portal.css";
import {
  AGENDA_TIME_ZONE_LABEL,
  civilDateIssue,
  civilDateToUtc,
  formatAgendaInstant,
} from "../shared/date-format.ts";
import { DeniedState, EmptyState, ErrorState, LoadingState } from "../shared/view-states.tsx";
import {
  EMPTY_AUDIT_FILTERS,
  auditActionLabel,
  auditActorRoleLabel,
  auditCategoryLabel,
  auditOutcomeLabel,
  auditResourceTypeLabel,
  auditResultLabel,
  toListAuditEventsArgs,
  useListAuditEvents,
  type AuditLogEntryData,
  type AuditLogFilterState,
} from "./admin-audit-data.ts";
import "./admin-audit.css";

/**
 * Vista de consulta de la bitácora de auditoría para Administración (TI2-176).
 *
 * Solo lectura: consulta registros de accesos relevantes, cambios,
 * exportaciones, eliminaciones y rechazos desde `api.presentation.audit.listAuditEvents`.
 * Nunca expone operaciones de edición ni eliminación de eventos ni contenido
 * sensible (notas internas, necesidades de acceso, correos o nombres).
 */

const AUDIT_DENIED_HINT =
  "Si crees que deberías consultar la bitácora de auditoría, pide acceso por el canal oficial.";

const UNEXPECTED_LOAD_ERROR = "No pudimos cargar la bitácora de auditoría. Inténtalo de nuevo.";

const UNEXPECTED_MORE_ERROR = "No pudimos cargar más registros de auditoría. Inténtalo de nuevo.";

type LoadStatus =
  | { readonly kind: "loading" }
  | { readonly kind: "denied" }
  | { readonly kind: "error"; readonly message: string }
  | {
      readonly kind: "loaded";
      readonly items: readonly AuditLogEntryData[];
      readonly hasMore: boolean;
      readonly nextCursor: string | null;
    };

function validateFilterDates(fromRaw: string, toRaw: string): string | null {
  const from = fromRaw.trim();
  const to = toRaw.trim();

  if (from !== "") {
    const fromIssue = civilDateIssue(from);
    if (fromIssue === "format") {
      return "Fecha de inicio: usa una fecha válida con formato AAAA-MM-DD.";
    }
    if (fromIssue === "impossible") {
      return "Fecha de inicio: esa fecha no existe en el calendario.";
    }
  }
  if (to !== "") {
    const toIssue = civilDateIssue(to);
    if (toIssue === "format") {
      return "Fecha de término: usa una fecha válida con formato AAAA-MM-DD.";
    }
    if (toIssue === "impossible") {
      return "Fecha de término: esa fecha no existe en el calendario.";
    }
  }
  if (from !== "" && to !== "") {
    if (to < from) {
      return "La fecha de término no puede ser anterior a la fecha de inicio.";
    }
    const inclusiveDays = Math.floor((civilDateToUtc(to) - civilDateToUtc(from)) / 86_400_000) + 1;
    if (inclusiveDays > AUDIT_MAX_PERIOD_DAYS) {
      return `El periodo consultado no puede superar ${AUDIT_MAX_PERIOD_DAYS} días.`;
    }
  }
  return null;
}

export function AdminAuditPage() {
  return (
    <PanelErrorBoundary subject="la bitácora de auditoría" tone="admin">
      <AdminAuditConsole />
    </PanelErrorBoundary>
  );
}

function AdminAuditConsole() {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const requestSeqRef = useRef(0);
  const listAuditEvents = useListAuditEvents();

  const [draft, setDraft] = useState<AuditLogFilterState>(EMPTY_AUDIT_FILTERS);
  const [applied, setApplied] = useState<AuditLogFilterState>(EMPTY_AUDIT_FILTERS);
  const [reloadCount, setReloadCount] = useState(0);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [state, setState] = useState<LoadStatus>({ kind: "loading" });
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;

    listAuditEvents(toListAuditEventsArgs(applied, null))
      .then((page) => {
        if (cancelled || requestSeqRef.current !== seq) return;
        setState({
          kind: "loaded",
          items: page.items,
          hasMore: page.hasMore,
          nextCursor: page.nextCursor,
        });
      })
      .catch((error: unknown) => {
        if (cancelled || requestSeqRef.current !== seq) return;
        const publicError = publicErrorOf(error);
        if (publicError?.code === UNAUTHORIZED_ERROR_CODE) {
          setState({ kind: "denied" });
          return;
        }
        if (publicError?.code === AUDIT_FILTERS_INVALID_ERROR_CODE) {
          setState({ kind: "error", message: publicError.message });
          return;
        }
        setState({ kind: "error", message: UNEXPECTED_LOAD_ERROR });
      });

    return () => {
      cancelled = true;
    };
  }, [applied, reloadCount, listAuditEvents]);

  function startReload(nextFilters: AuditLogFilterState) {
    setState({ kind: "loading" });
    setLoadingMore(false);
    setLoadMoreError(null);
    setApplied(nextFilters);
    setReloadCount((count) => count + 1);
  }

  function handleSubmitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const dateError = validateFilterDates(draft.from, draft.to);
    if (dateError !== null) {
      setFilterError(dateError);
      return;
    }
    setFilterError(null);
    startReload({
      from: draft.from.trim(),
      to: draft.to.trim(),
      category: draft.category,
      resourceType: draft.resourceType,
      outcome: draft.outcome,
      actorRole: draft.actorRole,
    });
  }

  function handleResetFilters() {
    setFilterError(null);
    setDraft(EMPTY_AUDIT_FILTERS);
    startReload(EMPTY_AUDIT_FILTERS);
  }

  function handleRefresh() {
    startReload(applied);
  }

  async function handleLoadMore() {
    if (state.kind !== "loaded" || !state.hasMore || state.nextCursor === null || loadingMore) {
      return;
    }
    const seq = requestSeqRef.current;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const nextPage = await listAuditEvents(toListAuditEventsArgs(applied, state.nextCursor));
      if (requestSeqRef.current !== seq) return;
      setState((current) => {
        if (current.kind !== "loaded") return current;
        const seen = new Set(current.items.map((item) => item.id));
        const appended = nextPage.items.filter((item) => !seen.has(item.id));
        return {
          kind: "loaded",
          items: [...current.items, ...appended],
          hasMore: nextPage.hasMore,
          nextCursor: nextPage.nextCursor,
        };
      });
    } catch (error) {
      if (requestSeqRef.current !== seq) return;
      const publicError = publicErrorOf(error);
      if (publicError?.code === UNAUTHORIZED_ERROR_CODE) {
        setState({ kind: "denied" });
        return;
      }
      setLoadMoreError(
        publicError?.code === AUDIT_FILTERS_INVALID_ERROR_CODE
          ? publicError.message
          : UNEXPECTED_MORE_ERROR,
      );
    } finally {
      if (requestSeqRef.current === seq) {
        setLoadingMore(false);
      }
    }
  }

  return (
    <section aria-labelledby="admin-audit-title">
      <h1 id="admin-audit-title" ref={headingRef} tabIndex={-1}>
        Bitácora de auditoría
      </h1>
      <p>
        Consulta en solo lectura los accesos relevantes, cambios, exportaciones, eliminaciones y
        rechazos registrados en el sistema.
      </p>
      <p className="student-portal__item-meta">
        Todas las fechas se muestran en zona horaria {AGENDA_TIME_ZONE_LABEL}. La bitácora no guarda
        ni muestra notas internas, necesidades de acceso, correos ni nombres personales.
      </p>

      <form
        className="admin-audit__filters"
        aria-label="Filtros de la bitácora de auditoría"
        onSubmit={handleSubmitFilters}
        noValidate
      >
        <div className="admin-audit__field">
          <label htmlFor="audit-from">Desde (AAAA-MM-DD)</label>
          <input
            id="audit-from"
            name="from"
            type="date"
            value={draft.from}
            onChange={(event) => setDraft((prev) => ({ ...prev, from: event.target.value }))}
          />
        </div>
        <div className="admin-audit__field">
          <label htmlFor="audit-to">Hasta (AAAA-MM-DD)</label>
          <input
            id="audit-to"
            name="to"
            type="date"
            value={draft.to}
            onChange={(event) => setDraft((prev) => ({ ...prev, to: event.target.value }))}
          />
        </div>
        <div className="admin-audit__field">
          <label htmlFor="audit-category">Categoría</label>
          <select
            id="audit-category"
            name="category"
            value={draft.category}
            onChange={(event) =>
              setDraft((prev) => ({
                ...prev,
                category: event.target.value as AuditCategory | "",
              }))
            }
          >
            <option value="">Todas las categorías</option>
            {AUDIT_CATEGORY_VALUES.map((category) => (
              <option key={category} value={category}>
                {auditCategoryLabel(category)}
              </option>
            ))}
          </select>
        </div>
        <div className="admin-audit__field">
          <label htmlFor="audit-resource-type">Recurso</label>
          <select
            id="audit-resource-type"
            name="resourceType"
            value={draft.resourceType}
            onChange={(event) =>
              setDraft((prev) => ({
                ...prev,
                resourceType: event.target.value as AuditResourceType | "",
              }))
            }
          >
            <option value="">Todos los recursos</option>
            {AUDIT_RESOURCE_TYPE_VALUES.map((resourceType) => (
              <option key={resourceType} value={resourceType}>
                {auditResourceTypeLabel(resourceType)}
              </option>
            ))}
          </select>
        </div>
        <div className="admin-audit__field">
          <label htmlFor="audit-outcome">Desenlace</label>
          <select
            id="audit-outcome"
            name="outcome"
            value={draft.outcome}
            onChange={(event) =>
              setDraft((prev) => ({
                ...prev,
                outcome: event.target.value as AuditOutcome | "",
              }))
            }
          >
            <option value="">Todos los desenlaces</option>
            {AUDIT_OUTCOME_VALUES.map((outcome) => (
              <option key={outcome} value={outcome}>
                {auditOutcomeLabel(outcome)}
              </option>
            ))}
          </select>
        </div>
        <div className="admin-audit__field">
          <label htmlFor="audit-actor-role">Rol del actor</label>
          <select
            id="audit-actor-role"
            name="actorRole"
            value={draft.actorRole}
            onChange={(event) =>
              setDraft((prev) => ({
                ...prev,
                actorRole: event.target.value as AuditActorRole | "",
              }))
            }
          >
            <option value="">Todos los roles</option>
            {AUDIT_ACTOR_ROLE_VALUES.map((actorRole) => (
              <option key={actorRole} value={actorRole}>
                {auditActorRoleLabel(actorRole)}
              </option>
            ))}
          </select>
        </div>
        <div className="admin-audit__actions">
          <button type="submit" className="student-portal__btn student-portal__btn--primary">
            Aplicar filtros
          </button>
          <button
            type="button"
            className="student-portal__btn admin-audit__btn--secondary"
            onClick={handleResetFilters}
          >
            Limpiar filtros
          </button>
          <button
            type="button"
            className="student-portal__btn admin-audit__btn--secondary"
            onClick={handleRefresh}
            disabled={state.kind === "loading"}
          >
            Actualizar
          </button>
        </div>
      </form>

      {filterError !== null ? (
        <p role="alert" className="student-portal__error">
          {filterError}
        </p>
      ) : null}

      {state.kind === "loading" ? (
        <LoadingState label="Cargando bitácora de auditoría…" />
      ) : state.kind === "denied" ? (
        <DeniedState tone="admin" description={AUDIT_DENIED_HINT} />
      ) : state.kind === "error" ? (
        <ErrorState tone="admin" message={state.message} onRetry={handleRefresh} />
      ) : state.items.length === 0 ? (
        <>
          <EmptyState
            title={
              state.hasMore
                ? "No encontramos coincidencias en el tramo más reciente."
                : "No hay registros de auditoría para los filtros seleccionados."
            }
          >
            <p>
              {state.hasMore
                ? "La búsqueda acotada revisó los registros más recientes sin coincidencias. Puedes continuar en registros anteriores o ajustar los filtros."
                : "Ajusta las fechas, la categoría, el recurso o el rol del actor, o limpia los filtros para revisar la actividad registrada."}
            </p>
          </EmptyState>
          {loadMoreError !== null ? (
            <p role="alert" className="student-portal__error">
              {loadMoreError}
            </p>
          ) : null}
          {state.hasMore ? (
            <div className="admin-audit__pager">
              <button
                type="button"
                className="student-portal__btn admin-audit__btn--secondary"
                disabled={loadingMore}
                aria-busy={loadingMore}
                onClick={() => void handleLoadMore()}
              >
                {loadingMore ? "Buscando registros anteriores…" : "Buscar en registros anteriores"}
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="admin-audit__toolbar">
            <p role="status" className="admin-audit__count">
              {state.items.length === 1
                ? "Mostrando 1 registro de auditoría"
                : `Mostrando ${state.items.length} registros de auditoría`}
            </p>
            <p className="admin-audit__order-note">Ordenados del más reciente al más antiguo</p>
          </div>
          <div className="admin-audit__table-wrap">
            <table className="admin-audit__table">
              <caption className="sr-only">
                Registros de auditoría ordenados del más reciente al más antiguo
              </caption>
              <thead>
                <tr>
                  <th scope="col">Fecha y hora</th>
                  <th scope="col">Acción</th>
                  <th scope="col">Categoría</th>
                  <th scope="col">Recurso</th>
                  <th scope="col">Actor</th>
                  <th scope="col">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {state.items.map((entry) => (
                  <AuditLogRow key={entry.id} entry={entry} />
                ))}
              </tbody>
            </table>
          </div>

          {loadMoreError !== null ? (
            <p role="alert" className="student-portal__error">
              {loadMoreError}
            </p>
          ) : null}

          {state.hasMore ? (
            <div className="admin-audit__pager">
              <button
                type="button"
                className="student-portal__btn admin-audit__btn--secondary"
                disabled={loadingMore}
                aria-busy={loadingMore}
                onClick={() => void handleLoadMore()}
              >
                {loadingMore ? "Cargando más registros…" : "Cargar más"}
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function AuditLogRow({ entry }: { readonly entry: AuditLogEntryData }) {
  const outcomeText = auditOutcomeLabel(entry.outcome);
  const resultText = auditResultLabel(entry.result);
  const showResultDetail = resultText !== outcomeText;

  return (
    <tr>
      <td data-label="Fecha y hora">{formatAgendaInstant(entry.occurredAt)}</td>
      <th scope="row" data-label="Acción">
        <span className="admin-audit__primary">{auditActionLabel(entry.action)}</span>
      </th>
      <td data-label="Categoría">{auditCategoryLabel(entry.category)}</td>
      <td data-label="Recurso">
        <span className="admin-audit__primary">{auditResourceTypeLabel(entry.resourceType)}</span>
        {entry.resourceId === null ? (
          <span className="admin-audit__sub">Sin referencia</span>
        ) : (
          <span className="admin-audit__opaque-id">{entry.resourceId}</span>
        )}
      </td>
      <td data-label="Actor">
        <span className="admin-audit__primary">{auditActorRoleLabel(entry.actorRole)}</span>
        {entry.actorId === null ? (
          <span className="admin-audit__sub">Sin cuenta vinculada</span>
        ) : (
          <span className="admin-audit__opaque-id">{entry.actorId}</span>
        )}
      </td>
      <td data-label="Resultado">
        <span
          className={
            entry.outcome === "denied"
              ? "admin-audit__badge admin-audit__badge--denied"
              : "admin-audit__badge admin-audit__badge--allowed"
          }
        >
          {outcomeText}
        </span>
        {showResultDetail ? <span className="admin-audit__sub">{resultText}</span> : null}
      </td>
    </tr>
  );
}
