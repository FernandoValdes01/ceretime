// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DemoAccessForm } from "./DemoAccessForm";

type DemoAccess =
  | { enabled: true; accounts: { role: string; email: string }[] }
  | { enabled: false }
  | undefined;

let mockedDemoAccess: DemoAccess;
const fetchMock = vi.fn();
const notifyMock = vi.fn();

vi.mock("convex/react", () => ({
  useQuery: () => mockedDemoAccess,
}));

vi.mock("../../infrastructure/auth/auth-client", () => ({
  authClient: {
    $fetch: (...args: unknown[]) => fetchMock(...args),
    $store: { notify: (...args: unknown[]) => notifyMock(...args) },
  },
}));

const ENABLED: DemoAccess = {
  enabled: true,
  accounts: [
    { role: "student", email: "demo.estudiante@alu.uct.cl" },
    { role: "professional", email: "demo.profesional@uct.cl" },
    { role: "intern", email: "demo.practicante@alu.uct.cl" },
    { role: "admin", email: "demo.administrador@uct.cl" },
  ],
};

beforeEach(() => {
  mockedDemoAccess = ENABLED;
  fetchMock.mockReset().mockResolvedValue({ data: { ok: true }, error: null });
  notifyMock.mockReset();
});

function typeCode(value: string) {
  fireEvent.change(screen.getByLabelText("Código de acceso"), { target: { value } });
}

afterEach(() => {
  cleanup();
});

describe("acceso de prueba", () => {
  test("no aparece cuando el backend no lo habilita", () => {
    mockedDemoAccess = { enabled: false };
    const { container } = render(<DemoAccessForm />);
    expect(container.innerHTML).toBe("");
  });

  test("ofrece un botón por rol", () => {
    render(<DemoAccessForm />);
    for (const label of ["Estudiante", "Profesional", "Practicante", "Administrador"]) {
      expect(screen.getByRole("button", { name: new RegExp(`Entrar como ${label}`) })).toBeTruthy();
    }
  });

  test("entra con el rol elegido y el código compartido", async () => {
    render(<DemoAccessForm />);
    typeCode("codigo-ficticio");
    fireEvent.click(screen.getByRole("button", { name: /Entrar como Profesional/ }));
    await waitFor(() => expect(notifyMock).toHaveBeenCalledWith("$sessionSignal"));
    expect(fetchMock).toHaveBeenCalledWith("/sign-in/demo", {
      method: "POST",
      body: { role: "professional", code: "codigo-ficticio" },
    });
  });

  test("un rechazo muestra un aviso y libera los botones", async () => {
    fetchMock.mockResolvedValue({ data: null, error: { status: 401 } });
    render(<DemoAccessForm />);
    typeCode("codigo-errado");
    const pressed = screen.getByRole("button", { name: /Entrar como Estudiante/ });
    pressed.focus();
    fireEvent.click(pressed);
    expect((await screen.findByRole("alert")).textContent).toContain("Revisa el código de acceso");
    const button = screen.getByRole<HTMLButtonElement>("button", {
      name: /Entrar como Estudiante/,
    });
    expect(button.getAttribute("aria-disabled")).toBe("false");
    expect(document.activeElement).toBe(button);
    expect(notifyMock).not.toHaveBeenCalled();
  });

  test("sin código no envía nada y lo pide", () => {
    render(<DemoAccessForm />);
    fireEvent.click(screen.getByRole("button", { name: /Entrar como Administrador/ }));
    expect(screen.getByRole("alert").textContent).toContain("código de acceso");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
