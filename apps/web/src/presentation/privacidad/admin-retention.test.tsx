// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { UNAUTHORIZED_ERROR_MESSAGE } from "../../../../../convex/domain/index.ts";
import type { RetentionRule } from "./admin-retention-data.ts";
import { AdminRetentionPage } from "./admin-retention.tsx";

/**
 * Pruebas de la política de conservación del Administrador (ADR-0003).
 *
 * La lectura y el guardado se sustituyen por módulo; la autorización y la
 * validación definitiva viven en Convex (`convex/tests/privacyRetention.test.ts`).
 * Acá se prueba que la pantalla muestra cada categoría con su regla, valida con
 * la regla del Dominio antes de enviar y traduce la denegación. Datos ficticios.
 */

const store = vi.hoisted(() => ({
  rules: undefined as readonly unknown[] | undefined | Error,
  save: vi.fn(),
}));

vi.mock("./admin-retention-data.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./admin-retention-data.ts")>();
  return {
    ...actual,
    useRetentionRules: () => {
      if (store.rules instanceof Error) throw store.rules;
      return store.rules;
    },
    useSaveRetentionRule: () => store.save,
  };
});

const REGLA_ATENCIONES: RetentionRule = {
  category: "appointments",
  retentionDays: 365,
  disposition: "anonymize",
  legalBasisNote: "Referencia ficticia",
  updatedAt: Date.UTC(2026, 10, 2),
};

function card(name: string) {
  return screen.getByRole("region", { name });
}

beforeEach(() => {
  store.rules = undefined;
  store.save.mockReset();
  store.save.mockResolvedValue({ ruleId: "rule-1" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("política de conservación del Administrador", () => {
  test("muestra carga mientras el Backend responde", () => {
    render(<AdminRetentionPage />);
    expect(screen.getByText("Cargando la política de conservación…")).toBeDefined();
  });

  test("muestra cada categoría con su regla o sin regla registrada", () => {
    store.rules = [REGLA_ATENCIONES];
    render(<AdminRetentionPage />);

    const atenciones = card("Atenciones");
    expect(within(atenciones).getByText("365 días")).toBeDefined();
    expect(
      within(atenciones).getByText("Anonimizar los necesarios para estadísticas"),
    ).toBeDefined();
    expect(within(atenciones).getByText("Referencia ficticia")).toBeDefined();
    const seguimiento = card("Seguimiento");
    expect(within(seguimiento).getByText("Sin plazo aprobado")).toBeDefined();
    expect(within(seguimiento).getByText("Sin regla registrada")).toBeDefined();
    expect(screen.getAllByRole("button", { name: /Editar la regla de/ })).toHaveLength(8);
  });

  test("guarda la regla editada y confirma el guardado", async () => {
    store.rules = [REGLA_ATENCIONES];
    render(<AdminRetentionPage />);

    fireEvent.click(screen.getByRole("button", { name: "Editar la regla de seguimiento" }));
    const seguimiento = card("Seguimiento");
    expect(document.activeElement).toBe(
      within(seguimiento).getByLabelText("Plazo en días (opcional)"),
    );
    fireEvent.change(within(seguimiento).getByLabelText("Plazo en días (opcional)"), {
      target: { value: "730" },
    });
    fireEvent.click(
      within(seguimiento).getByLabelText("Anonimizar los necesarios para estadísticas"),
    );
    fireEvent.click(within(seguimiento).getByRole("button", { name: "Guardar regla" }));

    await waitFor(() =>
      expect(store.save).toHaveBeenCalledWith({
        category: "follow_up",
        retentionDays: 730,
        disposition: "anonymize",
      }),
    );
    expect((await screen.findByRole("status")).textContent).toBe("Regla de seguimiento guardada.");
  });

  test("un plazo vacío se guarda sin días y un plazo inválido no se envía", async () => {
    store.rules = [REGLA_ATENCIONES];
    render(<AdminRetentionPage />);

    fireEvent.click(screen.getByRole("button", { name: "Editar la regla de atenciones" }));
    const atenciones = card("Atenciones");
    const plazo = within(atenciones).getByLabelText("Plazo en días (opcional)");
    fireEvent.change(plazo, { target: { value: "1.5" } });
    fireEvent.click(within(atenciones).getByRole("button", { name: "Guardar regla" }));

    expect(
      await within(atenciones).findByText("Escribe un número entero de días mayor que cero."),
    ).toBeDefined();
    expect(plazo.getAttribute("aria-invalid")).toBe("true");
    expect(store.save).not.toHaveBeenCalled();

    fireEvent.change(plazo, { target: { value: "" } });
    fireEvent.click(within(atenciones).getByRole("button", { name: "Guardar regla" }));
    await waitFor(() =>
      expect(store.save).toHaveBeenCalledWith({
        category: "appointments",
        disposition: "anonymize",
        legalBasisNote: "Referencia ficticia",
      }),
    );
  });

  test("la denegación del Backend muestra acceso denegado", () => {
    store.rules = new ConvexError(UNAUTHORIZED_ERROR_MESSAGE);
    render(<AdminRetentionPage />);

    expect(
      screen.getByText("Solo el responsable de privacidad configura la conservación."),
    ).toBeDefined();
    expect(screen.queryByRole("button", { name: /Editar la regla/ })).toBeNull();
  });

  test("un rechazo al guardar se informa sin cerrar el formulario", async () => {
    store.rules = [];
    store.save.mockRejectedValue(new Error("detalle interno del SDK"));
    render(<AdminRetentionPage />);

    fireEvent.click(screen.getByRole("button", { name: "Editar la regla de avisos" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar regla" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "No pudimos guardar la regla. Inténtalo de nuevo.",
    );
    expect(document.body.textContent).not.toContain("detalle interno del SDK");
    expect(screen.getByRole("button", { name: "Guardar regla" })).toBeDefined();
  });
});
