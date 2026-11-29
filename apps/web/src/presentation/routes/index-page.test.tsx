// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { WebSessionAndRole, WebSessionState } from "../session/session-state.ts";
import { IndexPage } from "./index-page.tsx";

type DemoAccess =
  | { enabled: true; accounts: { role: string; email: string }[] }
  | { enabled: false }
  | undefined;

let mockedDemoAccess: DemoAccess;
const navigateMock = vi.fn();

vi.mock("convex/react", () => ({
  useQuery: () => mockedDemoAccess,
}));

vi.mock("./navigation.ts", () => ({
  useNavigateToPath: () => navigateMock,
}));

vi.mock("../../infrastructure/auth/auth-client", () => ({
  authClient: { $fetch: vi.fn(), $store: { notify: vi.fn() } },
}));

vi.mock("../../infrastructure/convex/convex-client.ts", () => ({
  isBackendConfigured: true,
}));

const SESSION: WebSessionState = {
  status: "authenticated",
  email: "operadora.demo@alu.uct.cl",
  name: "Operadora Demo",
  population: "estudiante",
};

const PAIR: WebSessionAndRole = {
  session: SESSION,
  role: { status: "authenticated", role: "student", email: SESSION.email },
} as WebSessionAndRole;

const ENABLED: DemoAccess = {
  enabled: true,
  accounts: [
    { role: "student", email: "demo.estudiante@alu.uct.cl" },
    { role: "admin", email: "demo.administrador@uct.cl" },
  ],
};

function renderIndex() {
  return render(<IndexPage session={SESSION} pair={PAIR} />);
}

beforeEach(() => {
  navigateMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("portada con acceso de prueba", () => {
  test("con acceso habilitado muestra la elección de rol y no deriva", () => {
    mockedDemoAccess = ENABLED;
    renderIndex();
    expect(screen.getByRole("heading", { name: "Acceso de prueba" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Entrar como Administrador/ })).toBeTruthy();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  test("«Seguir con mi cuenta» deriva al portal del rol propio", () => {
    mockedDemoAccess = ENABLED;
    renderIndex();
    fireEvent.click(screen.getByRole("button", { name: "Seguir con mi cuenta" }));
    expect(navigateMock).toHaveBeenCalledWith("/estudiante");
    expect(screen.queryByRole("heading", { name: "Acceso de prueba" })).toBeNull();
  });

  test("mientras se consulta el acceso de prueba no deriva", () => {
    mockedDemoAccess = undefined;
    renderIndex();
    expect(navigateMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Acceso de prueba" })).toBeNull();
  });

  test("sin acceso de prueba deriva al portal como siempre", () => {
    mockedDemoAccess = { enabled: false };
    renderIndex();
    expect(navigateMock).toHaveBeenCalledWith("/estudiante");
    expect(screen.queryByRole("heading", { name: "Acceso de prueba" })).toBeNull();
  });
});

describe("retorno tras cambiar de cuenta en la misma pestaña", () => {
  const RETURN_KEY = "ceretime:post-login-redirect";

  function renderStaff(role: "admin" | "professional", email: string) {
    const session: WebSessionState = {
      status: "authenticated",
      email,
      name: "Cuenta de prueba",
      population: "personal",
    };
    const pair = {
      session,
      role: { status: "authenticated", role, email },
    } as WebSessionAndRole;
    return render(<IndexPage session={session} pair={pair} />);
  }

  beforeEach(() => {
    sessionStorage.clear();
    mockedDemoAccess = { enabled: false };
  });

  test("un Administrador con retorno al portal del Profesional va a su portal", () => {
    sessionStorage.setItem(RETURN_KEY, "/profesional/solicitudes");
    renderStaff("admin", "demo.administrador@uct.cl");
    expect(navigateMock).toHaveBeenCalledWith("/administrador");
    expect(sessionStorage.getItem(RETURN_KEY)).toBe(null);
  });

  test("un Profesional con retorno al portal del Estudiante va a su portal", () => {
    sessionStorage.setItem(RETURN_KEY, "/estudiante/atenciones");
    renderStaff("professional", "demo.profesional@uct.cl");
    expect(navigateMock).toHaveBeenCalledWith("/profesional");
  });

  test("un Profesional conserva el retorno dentro de su portal", () => {
    sessionStorage.setItem(RETURN_KEY, "/profesional/agenda");
    renderStaff("professional", "demo.profesional@uct.cl");
    expect(navigateMock).toHaveBeenCalledWith("/profesional/agenda");
  });

  test("un Estudiante con retorno al portal del personal va a su portal", () => {
    sessionStorage.setItem(RETURN_KEY, "/administrador/cuentas");
    renderIndex();
    expect(navigateMock).toHaveBeenCalledWith("/estudiante");
  });
});
