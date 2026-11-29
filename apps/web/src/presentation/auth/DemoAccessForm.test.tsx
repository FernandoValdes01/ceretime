// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DemoAccessForm, type DemoAccount } from "./DemoAccessForm";

const fetchMock = vi.fn();
const notifyMock = vi.fn();

vi.mock("../../infrastructure/auth/auth-client", () => ({
  authClient: {
    $fetch: (...args: unknown[]) => fetchMock(...args),
    $store: { notify: (...args: unknown[]) => notifyMock(...args) },
  },
}));

const ACCOUNTS: DemoAccount[] = [
  { role: "student", email: "demo.estudiante@alu.uct.cl" },
  { role: "professional", email: "demo.profesional@uct.cl" },
  { role: "intern", email: "demo.practicante@alu.uct.cl" },
  { role: "admin", email: "demo.administrador@uct.cl" },
];
const continueMock = vi.fn();

function renderForm() {
  return render(<DemoAccessForm accounts={ACCOUNTS} onContinue={continueMock} />);
}

beforeEach(() => {
  continueMock.mockReset();
  fetchMock.mockReset().mockResolvedValue({ data: { ok: true }, error: null });
  notifyMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("acceso de prueba", () => {
  test("ofrece un botón por rol", () => {
    renderForm();
    for (const label of ["Estudiante", "Profesional", "Practicante", "Administrador"]) {
      expect(screen.getByRole("button", { name: new RegExp(`Entrar como ${label}`) })).toBeTruthy();
    }
  });

  test("entra con el rol elegido", async () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: /Entrar como Profesional/ }));
    await waitFor(() => expect(notifyMock).toHaveBeenCalledWith("$sessionSignal"));
    expect(fetchMock).toHaveBeenCalledWith("/sign-in/demo", {
      method: "POST",
      body: { role: "professional" },
    });
  });

  test("un rechazo muestra un aviso y libera los botones", async () => {
    fetchMock.mockResolvedValue({ data: null, error: { status: 401 } });
    renderForm();
    const pressed = screen.getByRole("button", { name: /Entrar como Estudiante/ });
    pressed.focus();
    fireEvent.click(pressed);
    expect((await screen.findByRole("alert")).textContent).toContain(
      "No se pudo entrar con la cuenta de prueba",
    );
    const button = screen.getByRole<HTMLButtonElement>("button", {
      name: /Entrar como Estudiante/,
    });
    expect(button.getAttribute("aria-disabled")).toBe("false");
    expect(document.activeElement).toBe(button);
    expect(notifyMock).not.toHaveBeenCalled();
  });

  test("«Seguir con mi cuenta» no abre una cuenta de prueba", () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Seguir con mi cuenta" }));
    expect(continueMock).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
