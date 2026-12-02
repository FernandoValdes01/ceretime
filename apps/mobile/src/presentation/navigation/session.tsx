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
  type AuthCredentials,
  type AuthRole,
  type AuthSession,
  type DemoAccessAccount,
  type InstitutionalPopulation,
} from "../../domain/auth-models";
import { isInstitutionalAuthPort, type AuthPort } from "../../application/auth-port";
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
  readonly signIn: (credentials: AuthCredentials) => Promise<boolean>;
  readonly signInInstitutional: (population: InstitutionalPopulation) => Promise<boolean>;
  readonly signOut: () => Promise<boolean>;
  /** Acceso al selector de roles del prototipo simulado. */
  readonly selectRole: (role: AuthRole) => Promise<boolean>;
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

// Solo el ingreso institucional guarda sesión en el dispositivo y necesita recuperarla al abrir.
function startingSession(port: AuthPort): SessionState {
  return { ...initialSession(port), isRestoring: isInstitutionalAuthPort(port) };
}

// El acceso de prueba solo existe con la cuenta institucional; cualquier otra sesión sigue directo a su portal.
async function readDemoAccounts(port: AuthPort, session: AuthSession | null) {
  return session && isInstitutionalAuthPort(port) ? port.readDemoAccess() : [];
}

const SessionContext = createContext<NavigationSession | null>(null);

// Guarda la sesión actual y expone iniciar/cerrar sesión a toda la app.
// `operation` descarta respuestas de un intento anterior y `pendingOperation` impide dos a la vez.
export function NavigationSessionProvider({
  children,
  authPort,
  demoCredentials,
}: PropsWithChildren<{
  readonly authPort: AuthPort;
  readonly demoCredentials: Readonly<Record<AuthRole, AuthCredentials>>;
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
    let operationId = 0;
    if (isInstitutionalAuthPort(authPort)) {
      operationId = ++operation.current;
      pendingOperation.current = "restore";
      authPort
        .restoreSession()
        .then(async (restored) => ({
          restored,
          demoAccounts: await readDemoAccounts(authPort, restored),
        }))
        .then(
          ({ restored, demoAccounts }) => {
            if (operation.current !== operationId) return;
            pendingOperation.current = null;
            setState({
              ...initialSession(authPort),
              session: restored,
              status: restored ? "authenticated" : "unauthenticated",
              demoAccounts,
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
    }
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
        const demoAccounts = await readDemoAccounts(authPort, nextSession);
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

  const signIn = useCallback(
    async (credentials: AuthCredentials) =>
      isInstitutionalAuthPort(authPort) ? false : runSignIn(() => authPort.login(credentials)),
    [authPort, runSignIn],
  );

  const signInInstitutional = useCallback(
    async (population: InstitutionalPopulation) =>
      isInstitutionalAuthPort(authPort)
        ? runSignIn(() => authPort.signInInstitutional(population))
        : false,
    [authPort, runSignIn],
  );

  // Un rechazo conserva la sesión propia y la elección, para reintentar o seguir con la cuenta propia.
  const signInDemo = useCallback(
    async (demoRole: AuthRole) => {
      if (!isInstitutionalAuthPort(authPort)) return false;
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

  const selectRole = useCallback(
    (selectedRole: AuthRole) => signIn(demoCredentials[selectedRole]),
    [demoCredentials, signIn],
  );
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
        signIn,
        signInInstitutional,
        signOut,
        selectRole,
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
