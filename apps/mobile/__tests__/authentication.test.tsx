import { loginAs } from "./fixtures/router-dependencies";
import path from "node:path";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { renderRouter } from "expo-router/testing-library";
import type { AuthSession } from "../src/domain/auth-models";
import { createAuthStub } from "./fixtures/auth";
import { RoleHome } from "../src/presentation/components/role-home";
import { LoginScreen as Login } from "../src/presentation/auth/login-screen";
import {
  NavigationSessionProvider,
  useNavigationSession,
} from "../src/presentation/navigation/session";
import { internRoutes } from "../src/presentation/navigation/intern-routes";

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T | PromiseLike<T>) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: Deferred<T>["resolve"];
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

const fakeSession: AuthSession = {
  user: {
    id: "fake-user",
    displayName: "Usuario ficticio",
    email: "usuario@cereti.test",
    role: "estudiante",
    assignedAccompaniments: [],
  },
};

function ReadyLogin() {
  const { isRestoring } = useNavigationSession();
  return isRestoring ? null : <Login />;
}

function SessionContent() {
  const { session, isRestoring } = useNavigationSession();
  if (isRestoring) return null;
  return session ? (
    <RoleHome title="Inicio ficticio" description="Sesión activa." />
  ) : (
    <ReadyLogin />
  );
}

describe("ciclo de sesión de Mobile", () => {
  test("volver al proveedor anterior no recupera su sesión descartada", async () => {
    const first = createAuthStub();
    const second = createAuthStub();
    let current = first;
    function Wrapper({ children }: PropsWithChildren) {
      return <NavigationSessionProvider authPort={current}>{children}</NavigationSessionProvider>;
    }
    const { result, rerender } = renderHook(() => useNavigationSession(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isRestoring).toBe(false));
    await act(async () => {
      await result.current.signInInstitutional("estudiante");
    });
    expect(result.current.status).toBe("authenticated");
    current = second;
    rerender({});
    expect(result.current.session).toBeNull();
    current = first;
    rerender({});
    await waitFor(() => expect(result.current.status).toBe("unauthenticated"));
    expect(result.current.session).toBeNull();
  });
  test("expone loading mientras prepara el rol seleccionado", async () => {
    const result = deferred<AuthSession>();
    const authPort = createAuthStub({
      signInInstitutional: jest.fn(() => result.promise),
      logout: jest.fn(async () => undefined),
    });

    render(
      <NavigationSessionProvider authPort={authPort}>
        <ReadyLogin />
      </NavigationSessionProvider>,
    );
    const loginButton = await screen.findByRole("button", {
      name: "Continuar con cuenta @alu.uct.cl",
    });
    await act(async () => fireEvent.press(loginButton));
    expect(screen.getByText("Verificando tu cuenta…")).toBeOnTheScreen();
    expect(authPort.signInInstitutional).toHaveBeenCalledTimes(1);
    await act(async () => {
      result.resolve(fakeSession);
      await result.promise;
    });
    expect(screen.queryByText("Verificando tu cuenta…")).not.toBeOnTheScreen();
  });

  test("logout usa el adapter y no limpia la sesión antes de que termine", async () => {
    const logoutResult = deferred<void>();
    const authPort = createAuthStub({
      signInInstitutional: jest.fn(async () => fakeSession),
      logout: jest.fn(() => logoutResult.promise),
    });

    render(
      <NavigationSessionProvider authPort={authPort}>
        <SessionContent />
      </NavigationSessionProvider>,
    );
    const loginButton = await screen.findByRole("button", {
      name: "Continuar con cuenta @alu.uct.cl",
    });
    await act(async () => fireEvent.press(loginButton));
    await waitFor(() => expect(screen.getByText("Inicio ficticio")).toBeOnTheScreen());

    const logoutButton = screen.getByRole("button", { name: "Cerrar sesión" });
    await act(async () => {
      fireEvent.press(logoutButton);
      fireEvent.press(logoutButton);
      await Promise.resolve();
    });
    expect(authPort.logout).toHaveBeenCalledWith(fakeSession);
    expect(authPort.logout).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("progressbar", { name: "Cerrando sesión" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Cerrando sesión…" })).toBeDisabled();
    expect(screen.getByText("Inicio ficticio")).toBeOnTheScreen();
    await act(async () => {
      logoutResult.resolve(undefined);
      await logoutResult.promise;
    });
    expect(await screen.findByText("Ingresa a CERETI")).toBeOnTheScreen();
  });

  test("conserva la sesión, muestra el error y permite reintentar el logout", async () => {
    const retryResult = deferred<void>();
    const authPort = createAuthStub({
      signInInstitutional: jest.fn(async () => fakeSession),
      logout: jest
        .fn<Promise<void>, []>()
        .mockRejectedValueOnce(new Error("Detalle interno del SDK"))
        .mockReturnValueOnce(retryResult.promise),
    });

    render(
      <NavigationSessionProvider authPort={authPort}>
        <SessionContent />
      </NavigationSessionProvider>,
    );
    const loginButton = await screen.findByRole("button", {
      name: "Continuar con cuenta @alu.uct.cl",
    });
    await act(async () => fireEvent.press(loginButton));
    await waitFor(() => expect(screen.getByText("Inicio ficticio")).toBeOnTheScreen());

    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Cerrar sesión" }));
      await Promise.resolve();
    });
    expect(screen.getByText("Inicio ficticio")).toBeOnTheScreen();
    expect(screen.getByRole("alert")).toHaveTextContent("No fue posible cerrar sesión.");
    expect(screen.queryByText("Detalle interno del SDK")).toBeNull();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled();

    await act(async () => {
      fireEvent.press(screen.getByRole("button", { name: "Cerrar sesión" }));
      await Promise.resolve();
    });
    expect(authPort.logout).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Inicio ficticio")).toBeOnTheScreen();
    await act(async () => {
      retryResult.resolve(undefined);
      await retryResult.promise;
    });
    expect(await screen.findByText("Ingresa a CERETI")).toBeOnTheScreen();
  });

  test("cambiar de cuenta de Practicante descarta el listado de la sesión anterior", async () => {
    const appDirectory = path.resolve(__dirname, "../app");
    const navigation = renderRouter(appDirectory);
    await loginAs("Practicante");
    const objective = "Organizar apoyos para participar en actividades académicas.";
    expect(await screen.findByText(objective)).toBeOnTheScreen();

    fireEvent.press(screen.getByRole("button", { name: "Cerrar sesión" }));
    await screen.findByText("Ingresa a CERETI");

    await loginAs("Practicante sin asignación");
    expect(await screen.findByText("No tienes acompañamientos asignados")).toBeOnTheScreen();
    expect(screen.queryByText(objective)).not.toBeOnTheScreen();
    expect(navigation.getPathname()).toBe(internRoutes.assigned);
  });
});
