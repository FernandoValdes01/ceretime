// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createAppRouter } from "./router.tsx";
import type { WebSessionState } from "../session/session-state.ts";

/** Título del inicio del Estudiante: «Portal del Estudiante» mientras carga y el saludo después (TI2-177). */
const STUDENT_PORTAL_HEADING = /^(Portal del Estudiante|Hola, .+)$/;

let mockedSession: WebSessionState;
let mockedBackendConfigured = true;

vi.mock("convex/react", () => ({
  useQuery: () => mockedSession,
}));

// El índice lee el par sesión y rol: acá el rol no se usa (flujos de
// Estudiante o sin sesión), así que el par deriva de la sesión simulada.
vi.mock("../session/session-state", () => ({
  useSessionState: () => mockedSession,
  useSessionAndRole: () => {
    if (mockedSession === undefined) return undefined;
    if (mockedSession.status === "unauthenticated") {
      return { session: mockedSession, role: { status: "unauthenticated" } };
    }
    if (mockedSession.population === "estudiante") {
      return {
        session: mockedSession,
        role: { status: "authenticated", role: "student", email: mockedSession.email },
      };
    }
    return {
      session: mockedSession,
      role: { status: "unauthenticated" },
    };
  },
}));

vi.mock("../../infrastructure/auth/auth-client", () => ({
  authClient: { useSession: () => ({ isPending: false }), signOut: vi.fn() },
}));

vi.mock("../../infrastructure/convex/convex-client", () => ({
  convexUrl: "https://test.convex.cloud",
  convexSiteUrl: "https://test.convex.site",
  get isBackendConfigured() {
    return mockedBackendConfigured;
  },
  convexClient: {},
}));

const ESTUDIANTE: WebSessionState = {
  status: "authenticated",
  email: "estudiante@alu.uct.cl",
  name: "Estudiante Ficticio",
  population: "estudiante",
};

const PERSONAL: WebSessionState = {
  status: "authenticated",
  email: "personal@uct.cl",
  name: "Personal Ficticio",
  population: "personal",
};

const SIN_SESION: WebSessionState = { status: "unauthenticated" };

beforeEach(() => {
  vi.stubEnv("VITE_CONVEX_URL", "https://test.convex.cloud");
  vi.stubEnv("VITE_CONVEX_SITE_URL", "https://test.convex.site");
  sessionStorage.clear();
  mockedSession = undefined;
  mockedBackendConfigured = true;
});

afterEach(() => {
  cleanup();
});

function renderAt(path: string) {
  const router = createAppRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const view = render(<RouterProvider router={router} />);
  return { router, unmount: view.unmount };
}

describe("guard del portal del Estudiante (TI2-6)", () => {
  test("el acceso directo sin sesión redirige al acceso conservando el retorno", async () => {
    mockedSession = SIN_SESION;
    const { router } = renderAt("/estudiante");

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(router.state.location.search).toMatchObject({ redirect: "/estudiante" });
    const accessHeading = await screen.findByRole("heading", { name: "Ceretime" });
    expect(accessHeading).toBeDefined();
    expect(screen.queryByRole("heading", { name: STUDENT_PORTAL_HEADING })).toBeNull();
  });

  test("la sesión de otra población ve denegado sin contenido protegido", async () => {
    mockedSession = PERSONAL;
    const { router } = renderAt("/estudiante");

    await waitFor(() => expect(router.state.location.pathname).toBe("/denegado"));
    const deniedHeading = await screen.findByRole("heading", { name: "Acceso denegado" });
    expect(deniedHeading).toBeDefined();
    expect(screen.queryByRole("heading", { name: STUDENT_PORTAL_HEADING })).toBeNull();
  });

  test("el Estudiante con sesión ve el portal sin redirigir", async () => {
    mockedSession = ESTUDIANTE;
    const { router } = renderAt("/estudiante");

    const portalHeading = await screen.findByRole("heading", { name: STUDENT_PORTAL_HEADING });
    expect(portalHeading).toBeDefined();
    expect(router.state.location.pathname).toBe("/estudiante");
  });

  test("el denegado tampoco expone contenido protegido sin sesión", async () => {
    mockedSession = SIN_SESION;
    const { router } = renderAt("/denegado");

    const deniedHeading = await screen.findByRole("heading", { name: "Acceso denegado" });
    expect(deniedHeading).toBeDefined();
    expect(router.state.location.pathname).toBe("/denegado");
    expect(screen.queryByRole("heading", { name: STUDENT_PORTAL_HEADING })).toBeNull();
  });
});

describe("retorno post-login (TI2-6)", () => {
  test("el retorno OAuth en / navega a la ruta conservada una sola vez", async () => {
    mockedSession = SIN_SESION;
    const first = renderAt("/login?redirect=/estudiante");

    const accessHeading = await screen.findByRole("heading", { name: "Ceretime" });
    expect(accessHeading).toBeDefined();

    // El callback OAuth real vuelve a `/`: el índice consume el retorno.
    first.unmount();
    mockedSession = ESTUDIANTE;
    const { router } = renderAt("/");

    await waitFor(() => expect(router.state.location.pathname).toBe("/estudiante"));
    const portalHeading = await screen.findByRole("heading", { name: STUDENT_PORTAL_HEADING });
    expect(portalHeading).toBeDefined();
    expect(sessionStorage.getItem("ceretime:post-login-redirect")).toBe(null);
  });

  test("el retorno OAuth conserva la query del destino", async () => {
    mockedSession = SIN_SESION;
    const first = renderAt("/login?redirect=/estudiante?tab=solicitudes");

    const accessHeading = await screen.findByRole("heading", { name: "Ceretime" });
    expect(accessHeading).toBeDefined();

    first.unmount();
    mockedSession = ESTUDIANTE;
    const { router } = renderAt("/");

    await waitFor(() => expect(router.state.location.pathname).toBe("/estudiante"));
    expect(router.state.location.search).toMatchObject({ tab: "solicitudes" });
    expect(sessionStorage.getItem("ceretime:post-login-redirect")).toBe(null);
  });

  test("la sesión ya iniciada sin retorno muestra su estado con cierre", async () => {
    mockedSession = ESTUDIANTE;
    renderAt("/login");

    const sessionHeading = await screen.findByRole("heading", { name: "Sesión iniciada" });
    expect(sessionHeading).toBeDefined();
  });
});

describe("sin backend configurado (TI2-6)", () => {
  test("las rutas muestran el acceso con su estado explícito, sin cargar infinito", async () => {
    mockedBackendConfigured = false;
    mockedSession = undefined;

    const index = renderAt("/");
    const indexHeading = await screen.findByRole("heading", { name: "Ceretime" });
    expect(indexHeading).toBeDefined();
    expect(index.router.state.location.pathname).toBe("/");
    index.unmount();

    const portal = renderAt("/estudiante");
    const portalHeading = await screen.findByRole("heading", { name: "Ceretime" });
    expect(portalHeading).toBeDefined();
    expect(portal.router.state.location.pathname).toBe("/estudiante");
    expect(screen.queryByRole("heading", { name: STUDENT_PORTAL_HEADING })).toBeNull();
  });
});

describe("índice y rutas desconocidas (TI2-6)", () => {
  test("el índice sin sesión muestra el acceso (preserva el callback OAuth)", async () => {
    mockedSession = SIN_SESION;
    const { router } = renderAt("/");

    const indexHeading = await screen.findByRole("heading", { name: "Ceretime" });
    expect(indexHeading).toBeDefined();
    expect(router.state.location.pathname).toBe("/");
  });

  test("el índice con sesión de Estudiante deriva al portal", async () => {
    mockedSession = ESTUDIANTE;
    const { router } = renderAt("/");

    await waitFor(() => expect(router.state.location.pathname).toBe("/estudiante"));
  });

  test("una ruta desconocida muestra la página de no encontrado sin redirigir", async () => {
    mockedSession = SIN_SESION;
    const { router } = renderAt("/no-existe");

    const heading = await screen.findByRole("heading", { name: "Página no encontrada" });
    expect(heading).toBeDefined();
    expect(router.state.location.pathname).toBe("/no-existe");
    expect(document.title).toBe("Página no encontrada · CERETI");
    expect(screen.getByRole("link", { name: "Volver al inicio" }).getAttribute("href")).toBe("/");
  });
});

describe("títulos por pantalla (TI2-185)", () => {
  afterEach(() => {
    document.title = "";
  });

  test("la carga directa usa el título de la pantalla", async () => {
    mockedSession = SIN_SESION;
    renderAt("/denegado");

    await screen.findByRole("heading", { name: "Acceso denegado" });
    expect(document.title).toBe("Acceso denegado · CERETI");
  });

  test("la navegación actualiza el título", async () => {
    mockedSession = SIN_SESION;
    const { router } = renderAt("/");

    await screen.findByRole("heading", { name: "Ceretime" });
    expect(document.title).toBe("Acceso institucional · CERETI");

    await router.navigate({ to: "/denegado" });

    await screen.findByRole("heading", { name: "Acceso denegado" });
    expect(document.title).toBe("Acceso denegado · CERETI");
  });
});

describe("pie de página institucional del portal del Estudiante (TI2-188)", () => {
  test("muestra canales oficiales de CERETI, horario y enlace al aviso de privacidad", async () => {
    mockedSession = ESTUDIANTE;
    renderAt("/estudiante");

    await screen.findByRole("heading", { name: "Portal del Estudiante" });
    const footer = screen.getByRole("contentinfo", { name: "Información de contacto de CERETI" });
    const scope = within(footer);

    expect(scope.getByRole("heading", { name: "CERETI · UCT" })).toBeDefined();
    expect(scope.getByRole("heading", { name: "Contacto" })).toBeDefined();
    expect(scope.getByRole("heading", { name: "Horario de atención" })).toBeDefined();
    expect(scope.getByRole("link", { name: "+56 45 255 3779" }).getAttribute("href")).toBe(
      "tel:+56452553779",
    );
    expect(scope.getByRole("link", { name: "cereti@uct.cl" }).getAttribute("href")).toBe(
      "mailto:cereti@uct.cl",
    );
    expect(scope.getByText(/Campus San Juan Pablo II/)).toBeDefined();
    expect(scope.getByText(/Campus San Francisco/)).toBeDefined();
    expect(scope.getByText("Lunes a viernes, 09:00 a 17:00")).toBeDefined();
    expect(scope.getByRole("link", { name: "Aviso de privacidad" }).getAttribute("href")).toBe(
      "/privacidad",
    );

    const icons = footer.querySelectorAll("svg.app-shell__footer-icon");
    expect(icons.length).toBe(4);
    for (const icon of icons) {
      expect(icon.getAttribute("aria-hidden")).toBe("true");
    }
  });
});
