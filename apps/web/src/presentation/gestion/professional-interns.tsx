import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { UNAUTHORIZED_ERROR_CODE } from "../../../../../convex/domain/index.ts";
import { PanelErrorBoundary } from "../shared/panel-error-boundary.tsx";
import "../routes/student-portal.css";
import "./admin-lists.css";
import { publicErrorOf } from "../../infrastructure/convex/public-error.ts";
import {
  canEnableIntern,
  canHoldInternAccess,
  useEnableIntern,
  useInternAccounts,
  useRevokeAllInternAccess,
  type InternAccountItem,
  type InternAccountsPage,
} from "./professional-interns-data.ts";
import { RowMenu } from "./row-menu.tsx";
import { ModalDialog } from "../shared/modal-dialog.tsx";
import { Toast } from "./toast.tsx";
import { useToast } from "./use-toast.ts";
import {
  ACCESS_DENIED_MESSAGE,
  DeniedState,
  EmptyState,
  LoadingState,
} from "../shared/view-states.tsx";
import { staffAccountStatusLabel, staffInstitutionalStatusLabel } from "./admin-accounts-data.ts";

/**
 * Practicantes para el Profesional (TI2-170).
 *
 * Lista las cuentas practicantes con su habilitación y permite habilitar las
 * pendientes con `enableIntern` de TI2-140. La autorización vive en Convex:
 * sin permiso la lectura muestra acceso denegado y cada acción denegada avisa
 * sin revelar motivo. Habilitar no concede acompañamientos: la asignación se
 * hace por acompañamiento, en el detalle del Profesional. Desde aquí también
 * se retiran de una vez todos los accesos del practicante en los
 * acompañamientos a cargo de la sesión (RF-39).
 */

const PRACTICANTES_DENIED_HINT = "Si crees que deberías verlas, consulta con CERETI.";

export function ProfessionalInternsPage() {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { toast, showToast, dismissToast } = useToast();

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section aria-labelledby="professional-interns-title">
      <h1 id="professional-interns-title" ref={headingRef} tabIndex={-1}>
        Practicantes
      </h1>
      <p>
        Habilita cuentas practicantes y después asigna acompañamientos por cada caso. Los cambios se
        guardan en el sistema y persisten al recargar.
      </p>
      <p className="student-portal__item-meta">
        Habilitar una cuenta permite operar según su rol. No concede acceso a acompañamientos ni a
        notas internas.
      </p>
      <PanelErrorBoundary subject="los practicantes" tone="admin">
        <InternAccountsSection notify={showToast} />
      </PanelErrorBoundary>
      {toast !== null ? <Toast message={toast} onDismiss={dismissToast} /> : null}
    </section>
  );
}

/** Estado de la última página encadenada: decide el botón "Cargar más". */
type TailState = { readonly pending: boolean; readonly hasMore: boolean };

function InternAccountsSection({ notify }: { notify: (message: string) => void }) {
  const [pageCount, setPageCount] = useState(1);
  const [tail, setTail] = useState<TailState>({ pending: false, hasMore: false });
  const listRef = useRef<HTMLUListElement>(null);
  const rowsBeforeLoad = useRef<number | null>(null);
  const headingId = "professional-interns-list-title";

  useLayoutEffect(() => {
    if (tail.pending || rowsBeforeLoad.current === null) {
      return;
    }
    const items = listRef.current?.querySelectorAll("li:not(.admin-list__head)");
    const target =
      items?.[rowsBeforeLoad.current] ?? (tail.hasMore ? undefined : items?.[items.length - 1]);
    rowsBeforeLoad.current = null;
    (target as HTMLElement | undefined)?.querySelector("button")?.focus();
    if (target !== undefined && (target as HTMLElement).querySelector("button") === null) {
      (target as HTMLElement).focus();
    }
  }, [tail]);

  let firstPage: InternAccountsPage | undefined;
  try {
    // El hook se invoca primero y en todos los renders: el orden es estable
    // y el try solo clasifica el error ya lanzado, no condiciona la llamada.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    firstPage = useInternAccounts(null);
  } catch (error) {
    if (publicErrorOf(error)?.code === UNAUTHORIZED_ERROR_CODE) {
      return (
        <section aria-labelledby={headingId} className="student-portal__section admin-section">
          <div className="student-portal__section-head">
            <h2 id={headingId}>Cuentas practicantes</h2>
          </div>
          <DeniedState description={PRACTICANTES_DENIED_HINT} />
        </section>
      );
    }
    throw error;
  }

  if (firstPage === undefined) {
    return (
      <section aria-labelledby={headingId} className="student-portal__section admin-section">
        <div className="student-portal__section-head">
          <h2 id={headingId}>Cuentas practicantes</h2>
        </div>
        <LoadingState label="Cargando los practicantes…" />
      </section>
    );
  }

  if (firstPage.page.length === 0 && firstPage.isDone) {
    return (
      <section aria-labelledby={headingId} className="student-portal__section admin-section">
        <div className="student-portal__section-head">
          <h2 id={headingId}>Cuentas practicantes</h2>
        </div>
        <p>Cuentas con rol practicante, pendientes o habilitadas.</p>
        <EmptyState title="No hay cuentas practicantes.">
          <p>Cuando se registren practicantes, aparecerán aquí.</p>
        </EmptyState>
      </section>
    );
  }

  return (
    <section aria-labelledby={headingId} className="student-portal__section admin-section">
      <div className="student-portal__section-head">
        <h2 id={headingId}>Cuentas practicantes</h2>
      </div>
      <p>Cuentas con rol practicante, pendientes o habilitadas.</p>
      <ul ref={listRef} className="admin-list">
        <li className="admin-list__head admin-list__head--interns" aria-hidden="true">
          <span>Cuenta</span>
          <span>Estado</span>
          <span />
        </li>
        <InternAccountsPageLevel
          page={firstPage}
          index={0}
          pageCount={pageCount}
          onTail={setTail}
          notify={notify}
        />
      </ul>
      {tail.hasMore ? (
        <div className="student-portal__cta">
          <button
            type="button"
            className="student-portal__btn student-portal__btn--primary aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
            aria-disabled={tail.pending}
            aria-busy={tail.pending}
            onClick={() => {
              if (tail.pending) {
                return;
              }
              rowsBeforeLoad.current =
                listRef.current?.querySelectorAll("li:not(.admin-list__head)").length ?? 0;
              setPageCount((count) => count + 1);
            }}
          >
            {tail.pending ? "Cargando…" : "Cargar más"}
          </button>
          {tail.pending && (
            <span role="status" aria-live="polite" className="sr-only">
              Cargando más practicantes…
            </span>
          )}
        </div>
      ) : null}
    </section>
  );
}

function InternAccountsPageLevel({
  page,
  index,
  pageCount,
  onTail,
  notify,
}: {
  page: InternAccountsPage;
  index: number;
  pageCount: number;
  onTail: (tail: TailState) => void;
  notify: (message: string) => void;
}) {
  const canContinue = !page.isDone;
  const expanded = canContinue && index + 1 < pageCount;

  useLayoutEffect(() => {
    if (!expanded) {
      onTail({ pending: false, hasMore: canContinue });
    }
  }, [expanded, canContinue, onTail]);

  return (
    <>
      {page.page.map((account) => (
        <InternAccountRow key={account._id} account={account} notify={notify} />
      ))}
      {expanded ? (
        <InternAccountsPageFetcher
          cursor={page.continueCursor}
          index={index + 1}
          pageCount={pageCount}
          onTail={onTail}
          notify={notify}
        />
      ) : null}
    </>
  );
}

function InternAccountsPageFetcher({
  cursor,
  index,
  pageCount,
  onTail,
  notify,
}: {
  cursor: string;
  index: number;
  pageCount: number;
  onTail: (tail: TailState) => void;
  notify: (message: string) => void;
}) {
  const page = useInternAccounts(cursor);

  useLayoutEffect(() => {
    if (page === undefined) {
      onTail({ pending: true, hasMore: true });
    }
  }, [page, onTail]);

  if (page === undefined) {
    return null;
  }
  return (
    <InternAccountsPageLevel
      page={page}
      index={index}
      pageCount={pageCount}
      onTail={onTail}
      notify={notify}
    />
  );
}

function InternAccountRow({
  account,
  notify,
}: {
  account: InternAccountItem;
  notify: (message: string) => void;
}) {
  const enableAccount = useEnableIntern();
  const revokeAllAccess = useRevokeAllInternAccess();
  const [pendingAction, setPendingAction] = useState<"enable" | "revokeAll" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);
  const pendingRef = useRef(false);

  const institutionalLabel = staffInstitutionalStatusLabel(account.institutionalStatus);
  const vigenteLabel = staffAccountStatusLabel(account.accountStatus);

  async function runAction(
    action: "enable" | "revokeAll",
    run: () => Promise<string>,
    fallback: string,
  ) {
    if (pendingRef.current) {
      return;
    }
    pendingRef.current = true;
    setPendingAction(action);
    setActionError(null);
    try {
      notify(await run());
    } catch (error) {
      const publicError = publicErrorOf(error);
      if (publicError !== null) {
        setActionError(
          publicError.code === UNAUTHORIZED_ERROR_CODE
            ? ACCESS_DENIED_MESSAGE
            : publicError.message,
        );
      } else {
        setActionError(fallback);
      }
    } finally {
      pendingRef.current = false;
      setPendingAction(null);
      setConfirmRevokeAll(false);
    }
  }

  function runEnable() {
    return runAction(
      "enable",
      async () => {
        await enableAccount({ userId: account._id });
        return `Cuenta de ${account.fullName} habilitada.`;
      },
      "No pudimos habilitar la cuenta. Inténtalo de nuevo.",
    );
  }

  function runRevokeAll() {
    return runAction(
      "revokeAll",
      async () => {
        const { revokedCount } = await revokeAllAccess({ userId: account._id });
        return revokeAllMessage(account.fullName, revokedCount);
      },
      "No pudimos retirar los accesos. Inténtalo de nuevo.",
    );
  }

  const busy = pendingAction !== null;
  const canEnable = canEnableIntern(account.institutionalStatus);
  const canRevokeAll = canHoldInternAccess(account.institutionalStatus);

  return (
    <li tabIndex={-1}>
      <div className="admin-list__row admin-list__row--interns">
        <div className="admin-list__cell--main">
          <p className="admin-list__name">{account.fullName}</p>
          <p className="admin-list__sub">{account.email}</p>
        </div>
        <p className="admin-list__text">
          Estado: {institutionalLabel} · Cuenta: {vigenteLabel}
        </p>
        <div className="admin-list__actions">
          {canEnable || canRevokeAll ? (
            <RowMenu
              label={`Acciones para ${account.fullName}`}
              disabled={busy}
              items={[
                ...(canEnable
                  ? [
                      {
                        label: pendingAction === "enable" ? "Habilitando…" : "Habilitar cuenta",
                        onSelect: () => void runEnable(),
                      },
                    ]
                  : []),
                ...(canRevokeAll
                  ? [
                      {
                        label: "Retirar todos sus accesos",
                        onSelect: () => setConfirmRevokeAll(true),
                      },
                    ]
                  : []),
              ]}
            />
          ) : null}
        </div>
        {actionError !== null ? (
          <p role="alert" className="admin-list__feedback student-portal__error">
            {actionError}
          </p>
        ) : null}
        {confirmRevokeAll ? (
          <ModalDialog
            title="Retirar todos sus accesos"
            description={`${account.fullName} dejará de ver los acompañamientos que tienes a tu cargo. Los accesos que concedió otro profesional no cambian.`}
            onClose={() => setConfirmRevokeAll(false)}
            busy={pendingAction === "revokeAll"}
            className="admin-confirm"
          >
            <div className="admin-confirm__actions">
              <button
                type="button"
                className="student-portal__btn student-portal__btn--ghost"
                onClick={() => setConfirmRevokeAll(false)}
                disabled={pendingAction === "revokeAll"}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="student-portal__btn student-portal__btn--primary"
                onClick={() => void runRevokeAll()}
                disabled={pendingAction === "revokeAll"}
                aria-busy={pendingAction === "revokeAll"}
              >
                {pendingAction === "revokeAll" ? "Retirando…" : "Retirar accesos"}
              </button>
            </div>
          </ModalDialog>
        ) : null}
      </div>
    </li>
  );
}

/** Aviso tras retirar todos los accesos, con la cantidad que informa el Backend. */
function revokeAllMessage(fullName: string, revokedCount: number): string {
  if (revokedCount === 0) {
    return `${fullName} no tenía accesos en tus acompañamientos.`;
  }
  return revokedCount === 1
    ? `Retiramos el acceso de ${fullName} a 1 acompañamiento.`
    : `Retiramos el acceso de ${fullName} a ${revokedCount} acompañamientos.`;
}
