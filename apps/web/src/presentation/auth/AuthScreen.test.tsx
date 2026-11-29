// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GENERIC_AUTH_MESSAGES } from "../../application/session/institutional-login";
import { AccessibilityProvider } from "../accessibility/AccessibilityProvider";
import { AuthScreen } from "./AuthScreen";

type ServerState =
  | { status: "authenticated"; email: string; name: string; population: "estudiante" | "personal" }
  | { status: "unauthenticated" }
  | undefined;

let mockedServerState: ServerState;
const signOutMock = vi.fn();
const signInOAuth2Mock = vi.fn();

vi.mock("convex/react", () => ({
  useQuery: () => mockedServerState,
}));

vi.mock("../../infrastructure/auth/auth-client", () => ({
  authClient: {
    useSession: () => ({ isPending: false }),
    signIn: { oauth2: (...args: unknown[]) => signInOAuth2Mock(...args) },
    signOut: (...args: unknown[]) => signOutMock(...args),
  },
}));

vi.mock("../../infrastructure/convex/convex-client", () => ({
  convexUrl: "https://test.convex.cloud",
  convexSiteUrl: "https://test.convex.site",
  siteUrl: "",
  isBackendConfigured: true,
  convexClient: {},
}));

const SESION_ESTUDIANTE: ServerState = {
  status: "authenticated",
  email: "estudiante@alu.uct.cl",
  name: "Estudiante Ficticio",
  population: "estudiante",
};

beforeEach(() => {
  mockedServerState = { status: "unauthenticated" };
  signOutMock.mockReset().mockResolvedValue({});
  signInOAuth2Mock.mockReset().mockResolvedValue({});
});

afterEach(() => {
  cleanup();
});

describe("cierre de sesión (TI2-15)", () => {
  test("vuelve al acceso cuando el cierre invalida la sesión observada", async () => {
    // El mock simula la invalidación de Better Auth: el propio `signOut`
    // deja de exponer la sesión y el test solo comprueba que la pantalla
    // reacciona a ese estado (el `rerender` suple la reactividad de Convex,
    // que el mock estático no empuja solo).
    signOutMock.mockImplementation(async () => {
      mockedServerState = { status: "unauthenticated" };
      return {};
    });
    mockedServerState = SESION_ESTUDIANTE;
    const view = render(<AuthScreen />);
    await screen.findByRole("heading", { name: "Sesión iniciada" });

    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(() => expect(signOutMock).toHaveBeenCalledTimes(1));

    view.rerender(<AuthScreen />);
    await screen.findByRole("heading", { name: "Ceretime" });
  });

  test("no sale de la sesión solo por llamar a signOut: sigue el estado observado", async () => {
    // Fija el vínculo que el mock no puede probar por sí solo: la promesa
    // de `signOut` no mueve la pantalla; solo el estado observado por
    // `useQuery` la retorna al acceso (una navegación optimista fallaría aquí).
    mockedServerState = SESION_ESTUDIANTE;
    render(<AuthScreen />);
    await screen.findByRole("heading", { name: "Sesión iniciada" });

    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(() => expect(signOutMock).toHaveBeenCalledTimes(1));

    expect(await screen.findByRole("heading", { name: "Sesión iniciada" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Ceretime" })).toBeNull();
  });

  test("muestra el mensaje genérico cuando el cierre responde error", async () => {
    mockedServerState = SESION_ESTUDIANTE;
    signOutMock.mockResolvedValue({ error: { message: "falla interna" } });
    render(<AuthScreen />);
    await screen.findByRole("heading", { name: "Sesión iniciada" });

    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await screen.findByText(GENERIC_AUTH_MESSAGES.signOutError);
    expect(await screen.findByRole("heading", { name: "Sesión iniciada" })).toBeDefined();
  });

  test("muestra el mensaje genérico cuando el cierre rechaza", async () => {
    mockedServerState = SESION_ESTUDIANTE;
    signOutMock.mockRejectedValue(new Error("red caída"));
    render(<AuthScreen />);
    await screen.findByRole("heading", { name: "Sesión iniciada" });

    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await screen.findByText(GENERIC_AUTH_MESSAGES.signOutError);
    expect(signOutMock).toHaveBeenCalledTimes(1);
  });
});

describe("aviso de sesión expirada (TI2-15)", () => {
  test("anuncia el término cuando una sesión existente deja de ser reconocida", async () => {
    mockedServerState = SESION_ESTUDIANTE;
    const view = render(<AuthScreen />);
    await screen.findByRole("heading", { name: "Sesión iniciada" });

    mockedServerState = { status: "unauthenticated" };
    view.rerender(<AuthScreen />);
    await screen.findByText(GENERIC_AUTH_MESSAGES.sessionExpired);
    expect(await screen.findByRole("heading", { name: "Ceretime" })).toBeDefined();
  });
});

describe("inicio por población (TI2-131)", () => {
  test("cada botón abre el proveedor de su dominio", async () => {
    render(<AuthScreen />);
    fireEvent.click(screen.getByRole("button", { name: "Continuar con cuenta @alu.uct.cl" }));
    await waitFor(() => expect(signInOAuth2Mock).toHaveBeenCalledTimes(1));
    expect(signInOAuth2Mock.mock.calls[0][0]).toEqual({
      providerId: "google-alu",
      callbackURL: "/",
      errorCallbackURL: "/?auth=error",
    });

    cleanup();
    render(<AuthScreen />);
    fireEvent.click(screen.getByRole("button", { name: "Continuar con cuenta @uct.cl" }));
    await waitFor(() => expect(signInOAuth2Mock).toHaveBeenCalledTimes(2));
    expect(signInOAuth2Mock.mock.calls[1][0]).toMatchObject({ providerId: "google-uct" });
  });

  test("muestra el mensaje genérico cuando el inicio falla sin redirigir", async () => {
    signInOAuth2Mock.mockRejectedValue(new Error("fallo de red ficticio"));
    render(<AuthScreen />);
    fireEvent.click(screen.getByRole("button", { name: "Continuar con cuenta @uct.cl" }));
    expect(await screen.findByText(GENERIC_AUTH_MESSAGES.signInError)).toBeTruthy();
    expect(screen.queryByText(/fallo de red/)).toBeNull();
  });
});

describe("presentación institucional y accesibilidad del acceso (TI2-187)", () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("hc");
  });

  test("muestra la cabecera institucional, el emblema, el aviso de privacidad y el estado de carga", async () => {
    mockedServerState = undefined;
    const view = render(<AuthScreen />);

    expect(screen.getByAltText("Universidad Católica de Temuco").getAttribute("src")).toBe(
      "/uct-logo.png",
    );
    expect(screen.getByAltText("Emblema CERETI").getAttribute("src")).toBe("/cereti-emblema.jpg");
    expect(screen.getByRole("status").textContent).toBe(GENERIC_AUTH_MESSAGES.loading);
    const loadingCard = screen.getByRole("region", { name: "Ceretime" });
    expect(loadingCard.tagName).toBe("SECTION");
    expect(loadingCard.getAttribute("aria-labelledby")).toBe("auth-title");
    expect(
      within(loadingCard).getByRole("link", { name: "Aviso de privacidad" }).getAttribute("href"),
    ).toBe("/privacidad");

    mockedServerState = { status: "unauthenticated" };
    view.rerender(<AuthScreen />);
    expect(await screen.findByRole("heading", { name: "Ceretime" })).toBeDefined();
    const loginCard = screen.getByRole("region", { name: "Ceretime" });
    expect(
      within(loginCard).getByRole("link", { name: "Aviso de privacidad" }).getAttribute("href"),
    ).toBe("/privacidad");
  });

  test("expone las opciones de accesibilidad y activa alto contraste cuando existe AccessibilityProvider", () => {
    render(
      <AccessibilityProvider>
        <AuthScreen />
      </AccessibilityProvider>,
    );

    expect(screen.getByRole("banner")).toBeDefined();
    expect(screen.getByRole("main").id).toBe("contenido");
    expect(screen.getByRole("contentinfo")).toBeDefined();
    expect(document.querySelectorAll("main").length).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "Opciones de accesibilidad" }));
    fireEvent.click(screen.getByRole("switch", { name: /Alto contraste/ }));
    expect(document.documentElement.classList.contains("hc")).toBe(true);
  });

  test("retira ?auth=error de la URL al montar sin error durante el render", async () => {
    const previousUrl = window.location.pathname + window.location.search + window.location.hash;
    window.history.replaceState(null, "", "/?auth=error&error=access_denied");
    try {
      render(<AuthScreen />);
      expect(await screen.findByRole("alert")).toBeDefined();
      expect(screen.getByRole("alert").textContent).toBe(GENERIC_AUTH_MESSAGES.signInError);
      await waitFor(() => expect(window.location.search).toBe(""));
    } finally {
      window.history.replaceState(null, "", previousUrl);
    }
  });
});
