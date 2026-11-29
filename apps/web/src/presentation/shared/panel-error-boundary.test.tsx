// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ConvexError } from "convex/values";
import { afterEach, describe, expect, test, vi } from "vitest";
import { PanelErrorBoundary } from "./panel-error-boundary.tsx";

let failure: unknown = null;

function Lectura() {
  if (failure !== null) {
    throw failure;
  }
  return <p>Contenido ficticio cargado</p>;
}

function renderSection(tone?: "admin") {
  return render(
    <PanelErrorBoundary subject="la agenda" tone={tone}>
      <Lectura />
    </PanelErrorBoundary>,
  );
}

afterEach(() => {
  cleanup();
  failure = null;
  vi.restoreAllMocks();
});

describe("PanelErrorBoundary (TI4-70)", () => {
  test("una caída de red ofrece reintentar y el reintento vuelve a leer", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    failure = new TypeError("Failed to fetch");
    renderSection();

    expect(screen.getByRole("alert").textContent).toBe(
      "No pudimos cargar la agenda. Inténtalo de nuevo.",
    );
    expect(screen.queryByText(/Failed to fetch/)).toBeNull();

    failure = null;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(screen.getByText("Contenido ficticio cargado")).toBeDefined();
  });

  test("la denegación con código es permanente: aviso genérico sin reintento", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    failure = new ConvexError({ code: "unauthorized", message: "No autorizado" });
    renderSection();

    expect(screen.getByRole("alert").textContent).toMatch(/No autorizado/);
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
    expect(screen.queryByText(/No pudimos cargar/)).toBeNull();
  });

  test("la denegación con el texto anterior a TI2-181 se trata igual", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    failure = new ConvexError("No autorizado");
    renderSection("admin");

    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
    expect(screen.getByRole("alert").textContent).toMatch(/No autorizado/);
  });

  test("un error público que no es denegación se puede reintentar", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    failure = new ConvexError({ code: "conflict", message: "Conflicto ficticio" });
    renderSection("admin");

    expect(screen.getByRole("button", { name: "Reintentar" })).toBeDefined();
    expect(screen.queryByText(/Conflicto ficticio/)).toBeNull();
  });
});
