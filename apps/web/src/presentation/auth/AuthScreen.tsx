import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "convex/react";
// Provisorio (TI2-3): importa los tipos generados por ruta relativa hasta que
// el monorepo defina el alias o paquete interno compartido.
import { api } from "../../../../../convex/_generated/api";
import {
  GENERIC_AUTH_MESSAGES,
  POPULATION_LOGINS,
  getLoginRequest,
  type InstitutionalPopulation,
} from "../../application/session/institutional-login";
import { AccessibilityContext } from "../accessibility/accessibility-context";
import { AccessibilityMenu } from "../accessibility/AccessibilityMenu";
import { readAuthErrorNotice, removeAuthErrorParams } from "./auth-error";
import { authClient } from "../../infrastructure/auth/auth-client";
import { isBackendConfigured, siteUrl } from "../../infrastructure/convex/convex-client";
import "./auth.css";

/** Marco común del acceso institucional (TI2-187): fondo gráfico, cabecera UCT | CERETI, contenido principal y pie. */
function AuthShell({ children }: { children: ReactNode }) {
  const hasAccessibility = useContext(AccessibilityContext) !== null;

  return (
    <div className="auth-page">
      <div aria-hidden="true" className="auth-page__backdrop">
        <img src="/fondo-login.jpg" alt="" className="auth-page__backdrop-img" />
      </div>

      <header className="auth-header">
        <div className="auth-header__brand">
          <img
            src="/uct-logo.png"
            alt="Universidad Católica de Temuco"
            className="auth-header__uct-logo"
          />
          <div aria-hidden="true" className="auth-header__divider" />
          <div className="auth-header__unit">
            <span className="auth-header__unit-abbr">CERETI</span>
            <span className="auth-header__unit-name">
              Centro de Recursos Tecnológicos Inclusivos
            </span>
            <span className="auth-header__unit-dept">
              Dirección General de Inclusión y Acompañamiento Académico
            </span>
            <span className="auth-header__unit-dept">Vicerrectoría Académica</span>
          </div>
        </div>
        {hasAccessibility ? (
          <div className="auth-header__actions">
            <AccessibilityMenu />
          </div>
        ) : null}
      </header>

      <main id="contenido" tabIndex={-1} className="auth-stage">
        <section className="auth-card" aria-labelledby="auth-title">
          <div className="auth-card__medallion-wrap">
            <div className="auth-card__medallion">
              <img
                src="/cereti-emblema.jpg"
                alt="Emblema CERETI"
                className="auth-card__medallion-img"
              />
            </div>
          </div>
          {children}
          {/* El aviso es público (TI2-171): se lee antes de iniciar sesión. Un
              enlace simple, porque el acceso también se muestra fuera del router. */}
          <nav aria-label="Información de privacidad" className="auth-card__privacy">
            <a className="auth-link" href="/privacidad">
              Aviso de privacidad
            </a>
          </nav>
        </section>
      </main>

      <footer className="auth-footer">
        <p className="auth-footer__copy">© 2026 CERETI · Universidad Católica de Temuco</p>
      </footer>
    </div>
  );
}

/** Flecha decorativa de acción en los botones de inicio de sesión. */
function ButtonArrow() {
  return (
    <svg
      aria-hidden="true"
      className="auth-button__arrow"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M14 5l7 7m0 0l-7 7m7-7H3"
      />
    </svg>
  );
}

/**
 * Presentación: acceso institucional, cierre de sesión y estado de sesión (TI2-3, TI2-14, TI2-187).
 *
 * Solo proveedor, callback, logout y manejo de sesión. Sin roles ni reglas de
 * negocio: la pantalla no decide portales ni permisos. Los mensajes de error
 * son genéricos y no exponen motivos internos ni datos sensibles.
 */
export function AuthScreen() {
  const clientSession = authClient.useSession();
  const serverState = useQuery(api.presentation.session.getSessionState);
  const [notice, setNotice] = useState<string | null>(() =>
    readAuthErrorNotice(window.location.search),
  );
  const [pendingPopulation, setPendingPopulation] = useState<InstitutionalPopulation | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [prevServerStatus, setPrevServerStatus] = useState<
    "authenticated" | "unauthenticated" | undefined
  >(undefined);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Retira los parámetros de error OAuth tras montar (TI2-14) para no invocar
  // `history.replaceState` durante el render mientras el router escucha cambios.
  useEffect(() => {
    if (readAuthErrorNotice(window.location.search) === null) return;
    window.history.replaceState(
      null,
      "",
      window.location.pathname +
        removeAuthErrorParams(window.location.search) +
        window.location.hash,
    );
  }, []);

  const serverStatus = serverState?.status;
  const signedIn = serverStatus === "authenticated";

  // Sesión expirada: el servidor dejó de reconocer una sesión que existía.
  // Ajuste durante el render (patrón documentado de React), sin efectos.
  if (serverStatus !== prevServerStatus) {
    setPrevServerStatus(serverStatus);
    if (prevServerStatus === "authenticated" && serverStatus === "unauthenticated") {
      setPendingPopulation(null);
      setNotice(GENERIC_AUTH_MESSAGES.sessionExpired);
    }
  }

  const isLoading =
    isBackendConfigured && !signedIn && (clientSession.isPending || serverState === undefined);

  useEffect(() => {
    headingRef.current?.focus();
  }, [signedIn, isLoading]);

  async function handleSignIn(population: InstitutionalPopulation) {
    setPendingPopulation(population);
    setNotice(null);
    // `onError` + `catch`: si el flujo no redirige (fallo de red o rechazo
    // del servidor), los botones se liberan y se muestra el mensaje genérico.
    const reset = () => {
      setNotice(GENERIC_AUTH_MESSAGES.signInError);
      setPendingPopulation(null);
    };
    try {
      await authClient.signIn.oauth2(getLoginRequest(population, siteUrl), {
        onError: reset,
      });
    } catch {
      reset();
    }
  }

  async function handleSignOut() {
    if (isSigningOut) return;
    setIsSigningOut(true);
    setNotice(null);
    try {
      // Invalida la sesión en Better Auth; la verdad autoritativa vuelve a ser
      // `unauthenticated` en `getSessionState` y la pantalla retorna al acceso.
      // El cliente resuelve `{data, error}` sin lanzar ante un fallo de API,
      // por lo que un rechazo debe leerse en el resultado y no solo en `catch`.
      const signOutResult = await authClient.signOut();
      if (signOutResult?.error) {
        setNotice(GENERIC_AUTH_MESSAGES.signOutError);
      } else {
        setPendingPopulation(null);
      }
    } catch {
      setNotice(GENERIC_AUTH_MESSAGES.signOutError);
    } finally {
      setIsSigningOut(false);
    }
  }

  // El aviso explícito (expiración o error de callback) manda sobre el error
  // genérico del cliente para no ocultar la recuperación fallida ni filtrar motivos.
  const sessionErrorNotice =
    notice ?? (clientSession.error ? GENERIC_AUTH_MESSAGES.signInError : null);

  if (!isBackendConfigured) {
    return (
      <AuthShell>
        <div className="auth-card__head">
          <h1 id="auth-title" ref={headingRef} tabIndex={-1} className="auth-card__title">
            Ceretime
          </h1>
        </div>
        <p role="alert" className="auth-alert">
          {GENERIC_AUTH_MESSAGES.misconfigured}
        </p>
      </AuthShell>
    );
  }

  if (isLoading) {
    return (
      <AuthShell>
        <div className="auth-card__head">
          <h1 id="auth-title" ref={headingRef} tabIndex={-1} className="auth-card__title">
            Ceretime
          </h1>
        </div>
        <p role="status" aria-live="polite" className="auth-status">
          {GENERIC_AUTH_MESSAGES.loading}
        </p>
      </AuthShell>
    );
  }

  if (signedIn && serverState?.status === "authenticated") {
    return (
      <AuthShell>
        <div className="auth-card__head">
          <h1 id="auth-title" ref={headingRef} tabIndex={-1} className="auth-card__title">
            Sesión iniciada
          </h1>
          <p className="auth-card__subtitle">
            Conectado como <strong>{serverState.name || serverState.email}</strong>
          </p>
          <p className="auth-email">{serverState.email}</p>
        </div>
        {sessionErrorNotice ? (
          <p role="alert" className="auth-alert">
            {sessionErrorNotice}
          </p>
        ) : null}
        <button
          type="button"
          className="auth-button auth-button--primary auth-button--block"
          disabled={isSigningOut}
          aria-busy={isSigningOut}
          onClick={() => void handleSignOut()}
        >
          <span className="auth-button__label">
            {isSigningOut ? GENERIC_AUTH_MESSAGES.loading : "Cerrar sesión"}
          </span>
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="auth-card__head">
        <h1 id="auth-title" ref={headingRef} tabIndex={-1} className="auth-card__title">
          Ceretime
        </h1>
        <p className="auth-card__subtitle">Usa tu cuenta institucional de Google para continuar.</p>
      </div>

      <div className="auth-actions">
        {POPULATION_LOGINS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className="auth-button auth-button--primary"
            disabled={pendingPopulation !== null}
            aria-busy={pendingPopulation === entry.id}
            onClick={() => void handleSignIn(entry.id)}
          >
            <span className="auth-button__label">
              {pendingPopulation === entry.id ? GENERIC_AUTH_MESSAGES.loading : entry.buttonLabel}
            </span>
            <ButtonArrow />
          </button>
        ))}
      </div>

      {sessionErrorNotice ? (
        <div className="auth-feedback">
          <p role="alert" className="auth-alert">
            {sessionErrorNotice}
          </p>
        </div>
      ) : null}
    </AuthShell>
  );
}
