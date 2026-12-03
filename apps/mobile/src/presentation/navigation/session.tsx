import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";

import {
  institutionalLogins,
  type AuthRole,
  type AuthSession,
  type DemoAccessAccount,
  type InstitutionalPopulation,
} from "../../domain/auth-models";
import { type AuthPort } from "../../application/auth-port";
import { toMobileOperationError } from "../to-mobile-operation-error";

export type SessionStatus = "unauthenticated" | "loading" | "authenticated" | "error";

// El navegador vuelve igual si la persona cancela o Google rechaza la cuenta; no hay un motivo que mostrar.
const institutionalSignInIncompleteMessage = `No se completó el ingreso. Puedes intentarlo de nuevo con tu cuenta ${institutionalLogins
  .map(({ emailSuffix }) => emailSuffix)
  .join(" o ")}.`;

type NavigationSession = {
  readonly session: AuthSession | null;
  readonly role: AuthRole | null;
  readonly status: SessionStatus;
  readonly error: string | null;
  readonly accessDeniedRole: AuthRole | null;
  /** Verdadero mientras la app consulta al servidor si la sesión guardada sigue vigente. */
  readonly isRestoring: boolean;
  /** Cuentas de prueba que el servidor ofrece tras el ingreso institucional; vacío cuando no hay elección pendiente. */
  readonly demoAccounts: readonly DemoAccessAccount[];
  /** Reemplaza la sesión institucional por la cuenta de prueba de ese rol. */
  readonly signInDemo: (role: AuthRole) => Promise<boolean>;
  /** Descarta el acceso de prueba y sigue con la cuenta propia. */
  readonly continueWithOwnAccount: () => void;
  readonly signInInstitutional: (population: InstitutionalPopulation) => Promise<boolean>;
  readonly signOut: () => Promise<boolean>;
  readonly clearError: () => void;
  readonly recordAccessDenied: (role: AuthRole) => void;
  readonly dismissAccessDenied: () => void;
};

type SessionState = Pick<
  NavigationSession,
  "session" | "status" | "error" | "accessDeniedRole" | "isRestoring" | "demoAccounts"
> & {
  readonly port: AuthPort;
};

function initialSession(port: AuthPort): SessionState {
  return {
    port,
    session: null,
    status: "unauthenticated",
    error: null,
    accessDeniedRole: null,
    isRestoring: false,
    demoAccounts: [],
  };
}

function startingSession(port: AuthPort): SessionState {
  return { ...initialSession(port), isRestoring: true };
}

const SessionContext = createContext<NavigationSession | null>(null);

// Guarda la sesión actual y expone iniciar/cerrar sesión a toda la app.
// `operation` descarta respuestas de un intento anterior y `pendingOperation` impide dos a la vez.
export function NavigationSessionProvider({
  children,
  authPort,
}: PropsWithChildren<{
  readonly authPort: AuthPort;
}>) {
  const [state, setState] = useState(() => startingSession(authPort));
  const current = state.port === authPort ? state : startingSession(authPort);
  // Registrar la nueva fuente impide recuperar una sesión descartada al volver a la anterior.
  if (state.port !== authPort) setState(current);
  const operation = useRef(0);
  const pendingOperation = useRef<"restore" | "login" | "logout" | null>(null);
  const activePort = useRef<AuthPort | null>(authPort);

  useEffect(() => {
    activePort.current = authPort;
    const operationId = ++operation.current;
    pendingOperation.current = "restore";
    authPort.restoreSession().then(
      (restored) => {
        if (operation.current !== operationId) return;
        pendingOperation.current = null;
        setState({
          ...initialSession(authPort),
          session: restored,
          status: restored ? "authenticated" : "unauthenticated",
        });
      },
      (cause) => {
        if (operation.current !== operationId) return;
        pendingOperation.current = null;
        setState({
          ...initialSession(authPort),
          status: "error",
          error: toMobileOperationError(cause, "No fue posible recuperar tu sesión.").message,
        });
      },
    );
    return () => {
      activePort.current = null;
      operation.current += 1;
      pendingOperation.current = null;
    };
  }, [authPort]);

  // Un solo intento a la vez; `signIn` devuelve `null` cuando la persona no completó el ingreso.
  const runSignIn = useCallback(
    async (signIn: () => Promise<AuthSession | null>) => {
      if (activePort.current !== authPort || pendingOperation.current) return false;
      const operationId = ++operation.current;
      pendingOperation.current = "login";
      setState((previous) => ({ ...previous, status: "loading", error: null }));
      try {
        const nextSession = await signIn();
        const demoAccounts = nextSession ? await authPort.readDemoAccess() : [];
        if (operation.current !== operationId) return false;
        if (!nextSession) {
          setState({
            ...initialSession(authPort),
            status: "error",
            error: institutionalSignInIncompleteMessage,
          });
          return false;
        }
        setState({
          ...initialSession(authPort),
          session: nextSession,
          status: "authenticated",
          demoAccounts,
        });
        return true;
      } catch (cause) {
        if (operation.current !== operationId) return false;
        setState({
          ...initialSession(authPort),
          status: "error",
          error: toMobileOperationError(cause, "No fue posible iniciar sesión.").message,
        });
        return false;
      } finally {
        if (operation.current === operationId) pendingOperation.current = null;
      }
    },
    [authPort],
  );

  const signInInstitutional = useCallback(
    async (population: InstitutionalPopulation) =>
      runSignIn(() => authPort.signInInstitutional(population)),
    [authPort, runSignIn],
  );

  // Un rechazo conserva la sesión propia y la elección, para reintentar o seguir con la cuenta propia.
  const signInDemo = useCallback(
    async (demoRole: AuthRole) => {
      if (activePort.current !== authPort || pendingOperation.current) return false;
      const operationId = ++operation.current;
      pendingOperation.current = "login";
      setState((previous) => ({ ...previous, status: "loading", error: null }));
      try {
        const nextSession = await authPort.signInDemo(demoRole);
        if (operation.current !== operationId) return false;
        setState({
          ...initialSession(authPort),
          session: nextSession,
          status: nextSession ? "authenticated" : "unauthenticated",
        });
        return nextSession !== null;
      } catch (cause) {
        if (operation.current !== operationId) return false;
        setState((previous) => ({
          ...previous,
          status: "error",
          error: toMobileOperationError(cause, "No fue posible entrar con la cuenta de prueba.")
            .message,
        }));
        return false;
      } finally {
        if (operation.current === operationId) pendingOperation.current = null;
      }
    },
    [authPort],
  );

  const continueWithOwnAccount = useCallback(() => {
    if (pendingOperation.current) return;
    setState((previous) => ({
      ...previous,
      demoAccounts: [],
      status: "authenticated",
      error: null,
    }));
  }, []);

  const signOut = useCallback(async () => {
    if (activePort.current !== authPort || pendingOperation.current) return false;
    const operationId = ++operation.current;
    pendingOperation.current = "logout";
    setState((previous) => ({ ...previous, status: "loading", error: null }));
    try {
      await authPort.logout(current.session);
      if (operation.current !== operationId) return false;
      setState(initialSession(authPort));
      return true;
    } catch (cause) {
      if (operation.current !== operationId) return false;
      setState((previous) => ({
        ...previous,
        status: "error",
        error: toMobileOperationError(cause, "No fue posible cerrar sesión.").message,
      }));
      return false;
    } finally {
      if (operation.current === operationId) pendingOperation.current = null;
    }
  }, [authPort, current.session]);

  const clearError = useCallback(() => setState((previous) => ({ ...previous, error: null })), []);
  const recordAccessDenied = useCallback((deniedRole: AuthRole) => {
    setState((previous) => ({ ...previous, accessDeniedRole: deniedRole }));
  }, []);
  const dismissAccessDenied = useCallback(
    () => setState((previous) => ({ ...previous, accessDeniedRole: null })),
    [],
  );

  return (
    <SessionContext.Provider
      value={{
        session: current.session,
        role: current.session?.user.role ?? null,
        status: current.status,
        error: current.error,
        accessDeniedRole: current.accessDeniedRole,
        isRestoring: current.isRestoring,
        demoAccounts: current.demoAccounts,
        signInDemo,
        continueWithOwnAccount,
        signInInstitutional,
        signOut,
        clearError,
        recordAccessDenied,
        dismissAccessDenied,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useNavigationSession() {
  const session = useContext(SessionContext);
  if (!session) {
    throw new Error("La navegación necesita NavigationSessionProvider.");
  }
  return session;
}

export function useOptionalNavigationSession() {
  return useContext(SessionContext);
}
