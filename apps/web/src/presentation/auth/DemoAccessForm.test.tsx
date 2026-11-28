// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DemoAccessForm } from "./DemoAccessForm";

type DemoAccess =
  | { enabled: true; accounts: { role: string; email: string }[] }
  | { enabled: false }
  | undefined;

let mockedDemoAccess: DemoAccess;
const signInEmailMock = vi.fn();

vi.mock("convex/react", () => ({
  useQuery: () => mockedDemoAccess,
}));

vi.mock("../../infrastructure/auth/auth-client", () => ({
  authClient: {
    signIn: { email: (...args: unknown[]) => signInEmailMock(...args) },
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
  signInEmailMock.mockReset().mockResolvedValue({ data: {} });
});

afterEach(() => {
  cleanup();
});

describe("acceso de prueba", () => {
  test("no aparece cuando el backend no lo habilita", () => {
    mockedDemoAccess = { enabled: false };
    const { container } = render(<DemoAccessForm />);
    expect(container.innerHTML).toBe("");
  });

  test("entra con la cuenta del rol elegido y la contraseña escrita", async () => {
    render(<DemoAccessForm />);
    fireEvent.click(screen.getByRole("radio", { name: /Profesional/ }));
    fireEvent.change(screen.getByLabelText("Contraseña de prueba"), {
      target: { value: "contraseña-ficticia" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar como Profesional" }));
    await waitFor(() =>
      expect(signInEmailMock).toHaveBeenCalledWith({
        email: "demo.profesional@uct.cl",
        password: "contraseña-ficticia",
      }),
    );
  });

  test("un rechazo muestra un aviso genérico y libera el botón", async () => {
    signInEmailMock.mockResolvedValue({ error: { status: 401 } });
    render(<DemoAccessForm />);
    fireEvent.change(screen.getByLabelText("Contraseña de prueba"), {
      target: { value: "incorrecta" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar como Estudiante" }));
    expect((await screen.findByRole("alert")).textContent).toContain("No se pudo iniciar sesión");
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Entrar como Estudiante" }).disabled,
    ).toBe(false);
  });
});
