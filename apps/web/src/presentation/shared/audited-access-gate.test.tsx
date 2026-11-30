// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { AUDIT_CONTRACT_VERSION } from "../../../../../convex/domain/index.ts";
import { AccompanimentInternalNotesSection } from "../gestion/accompaniment-internal-notes.tsx";
import { AuditedAccessGate } from "./audited-access-gate.tsx";

const actionMock = vi.fn();

vi.mock("convex/react", () => ({
  useAction: () => actionMock,
}));

beforeEach(() => {
  actionMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("AuditedAccessGate (TI2-176)", () => {
  test("bloquea el contenido mientras audita y solo lo muestra tras confirmar recordSensitiveAccess", async () => {
    let resolveAudit: ((value: { recorded: boolean }) => void) | undefined;
    actionMock.mockReturnValue(
      new Promise<{ recorded: boolean }>((resolve) => {
        resolveAudit = resolve;
      }),
    );

    render(
      <AuditedAccessGate
        target={{ kind: "accompaniment", accompanimentId: "acomp-1" }}
        loadingLabel="Verificando acceso…"
      >
        <p>Contenido confidencial</p>
      </AuditedAccessGate>,
    );

    expect(screen.getByText("Verificando acceso…")).toBeTruthy();
    expect(screen.queryByText("Contenido confidencial")).toBeNull();
    expect(actionMock).toHaveBeenCalledWith({
      target: { kind: "accompaniment", accompanimentId: "acomp-1" },
      version: AUDIT_CONTRACT_VERSION,
    });

    resolveAudit?.({ recorded: true });
    await waitFor(() => {
      expect(screen.getByText("Contenido confidencial")).toBeTruthy();
    });
  });

  test("muestra acceso denegado y nunca renderiza el recurso si el servidor rechaza", async () => {
    actionMock.mockRejectedValue(
      new ConvexError({ code: "unauthorized", message: "No autorizado" }),
    );

    render(
      <AuditedAccessGate
        target={{ kind: "report" }}
        loadingLabel="Cargando reportes…"
        deniedTitle="No tienes acceso a los reportes."
        tone="admin"
      >
        <p>Datos agregados</p>
      </AuditedAccessGate>,
    );

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("No tienes acceso a los reportes.");
    });
    expect(screen.queryByText("Datos agregados")).toBeNull();
  });

  test("ante fallo técnico oculta el recurso y permite reintentar", async () => {
    actionMock
      .mockRejectedValueOnce(new Error("fallo de red"))
      .mockResolvedValueOnce({ recorded: true });

    render(
      <AuditedAccessGate
        target={{ kind: "request", requestId: "sol-1" }}
        loadingLabel="Cargando solicitud…"
      >
        <p>Detalle sensible</p>
      </AuditedAccessGate>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Reintentar" })).toBeTruthy();
    });
    expect(screen.queryByText("Detalle sensible")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => {
      expect(screen.getByText("Detalle sensible")).toBeTruthy();
    });
    expect(actionMock).toHaveBeenCalledTimes(2);
  });
});

describe("AccompanimentInternalNotesSection (TI2-176)", () => {
  test("lee notas internas mediante la acción auditada y muestra el resultado o la denegación", async () => {
    actionMock.mockResolvedValueOnce({
      page: [
        {
          _id: "nota-1" as Id<"followUpNotes">,
          accompanimentId: "acomp-1" as Id<"accompaniments">,
          body: "Nota clínica interna de prueba.",
        },
      ],
      isDone: true,
      continueCursor: "",
    });

    render(
      <AccompanimentInternalNotesSection accompanimentId={"acomp-1" as Id<"accompaniments">} />,
    );

    await waitFor(() => {
      expect(screen.getByText("Nota clínica interna de prueba.")).toBeTruthy();
    });
    expect(actionMock).toHaveBeenCalledWith({
      accompanimentId: "acomp-1",
      paginationOpts: { numItems: 20, cursor: null },
    });

    cleanup();
    actionMock.mockReset();
    actionMock.mockRejectedValueOnce(
      new ConvexError({ code: "unauthorized", message: "No autorizado" }),
    );

    render(
      <AccompanimentInternalNotesSection accompanimentId={"acomp-2" as Id<"accompaniments">} />,
    );
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "No tienes acceso a las notas internas de este acompañamiento.",
      );
    });
  });
});
