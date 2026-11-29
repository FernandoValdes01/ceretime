// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  AUDIT_CONTRACT_VERSION,
  AUDIT_FILTERS_INVALID_ERROR_CODE,
  AUDIT_PAGE_LIMIT_DEFAULT,
  UNAUTHORIZED_ERROR_CODE,
  UNAUTHORIZED_ERROR_MESSAGE,
} from "../../../../../convex/domain/index.ts";
import type { AuditLogEntryData, AuditLogPageData } from "./admin-audit-data.ts";
import { AdminAuditPage } from "./admin-audit.tsx";

const mocks = vi.hoisted(() => ({
  listAuditEvents: vi.fn(),
}));

vi.mock("convex/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("convex/react")>();
  return {
    ...actual,
    useAction: () => mocks.listAuditEvents,
  };
});

function sampleEntry(overrides: Partial<AuditLogEntryData> = {}): AuditLogEntryData {
  return {
    id: "audit-row-1",
    action: "report:exported",
    category: "export",
    actorId: "user_admin_1",
    actorRole: "admin",
    resourceType: "report",
    resourceId: "report_export_1",
    result: "succeeded",
    outcome: "allowed",
    occurredAt: Date.UTC(2026, 9, 15, 14, 30),
    ...overrides,
  };
}

function pageOf(
  items: AuditLogEntryData[],
  options: { hasMore?: boolean; nextCursor?: string | null } = {},
): AuditLogPageData {
  return {
    items,
    hasMore: options.hasMore ?? false,
    nextCursor: options.nextCursor ?? null,
    version: AUDIT_CONTRACT_VERSION,
  };
}

beforeEach(() => {
  mocks.listAuditEvents.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("AdminAuditPage (TI2-176)", () => {
  test("muestra estado de carga mientras responde la consulta inicial", () => {
    mocks.listAuditEvents.mockReturnValue(new Promise(() => {}));
    render(<AdminAuditPage />);
    expect(screen.getByRole("status").textContent).toContain("Cargando bitácora de auditoría");
  });

  test("muestra acceso denegado sin revelar motivo cuando Convex rechaza", async () => {
    mocks.listAuditEvents.mockRejectedValue(
      new ConvexError({
        code: UNAUTHORIZED_ERROR_CODE,
        message: UNAUTHORIZED_ERROR_MESSAGE,
      }),
    );
    render(<AdminAuditPage />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(UNAUTHORIZED_ERROR_MESSAGE);
    expect(screen.queryByRole("table")).toBeNull();
  });

  test("muestra error controlado y error inesperado con reintento funcional", async () => {
    mocks.listAuditEvents
      .mockRejectedValueOnce(
        new ConvexError({
          code: AUDIT_FILTERS_INVALID_ERROR_CODE,
          message: "El periodo consultado no puede superar 366 días.",
        }),
      )
      .mockRejectedValueOnce(new Error("Fallo de red simulado"))
      .mockResolvedValueOnce(pageOf([sampleEntry()]));

    render(<AdminAuditPage />);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "El periodo consultado no puede superar 366 días.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "No pudimos cargar la bitácora de auditoría",
    );

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Reporte agregado exportado")).toBeDefined();
    expect(mocks.listAuditEvents).toHaveBeenCalledTimes(3);
  });

  test("muestra estado vacío cuando no hay registros para los filtros", async () => {
    mocks.listAuditEvents.mockResolvedValue(pageOf([]));
    render(<AdminAuditPage />);

    expect(
      await screen.findByText("No hay registros de auditoría para los filtros seleccionados."),
    ).toBeDefined();
    expect(screen.queryByRole("table")).toBeNull();
  });

  test("renderiza registros en español, zona America/Santiago y sin acciones de edición o borrado", async () => {
    mocks.listAuditEvents.mockResolvedValue(
      pageOf([
        sampleEntry({
          id: "audit-1",
          action: "audit:read",
          category: "rejection",
          actorId: "user_student_1",
          actorRole: "student",
          resourceType: "audit_log",
          resourceId: null,
          result: "denied",
          outcome: "denied",
        }),
        sampleEntry({
          id: "audit-2",
          action: "booked",
          category: "change",
          actorId: "user_student_1",
          actorRole: "student",
          resourceType: "appointment",
          resourceId: "appt_42",
          result: "scheduled",
          outcome: "allowed",
        }),
      ]),
    );

    render(<AdminAuditPage />);

    expect(await screen.findByRole("heading", { name: "Bitácora de auditoría" })).toBeDefined();
    expect(screen.getByText("Mostrando 2 registros de auditoría")).toBeDefined();
    expect(screen.getByText("Consulta de bitácora de auditoría")).toBeDefined();
    expect(screen.getByText("Atención reservada")).toBeDefined();
    expect(screen.getByText("Programada")).toBeDefined();
    expect(screen.getAllByText(/America\/Santiago/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Sin referencia")).toBeDefined();

    // Vista estrictamente de solo lectura: nunca ofrece editar ni eliminar registros.
    expect(screen.queryByRole("button", { name: /editar|modificar|eliminar|borrar/i })).toBeNull();
  });

  test("pagina con cursor al pulsar Cargar más y conserva filas si falla la siguiente página", async () => {
    mocks.listAuditEvents
      .mockResolvedValueOnce(
        pageOf([sampleEntry({ id: "audit-page-1", action: "report:exported" })], {
          hasMore: true,
          nextCursor: "1760538600000|1760538600000|audit-page-1",
        }),
      )
      .mockRejectedValueOnce(new Error("Corte temporal"))
      .mockResolvedValueOnce(
        pageOf(
          [
            sampleEntry({
              id: "audit-page-2",
              action: "availability:exception_deleted",
              category: "deletion",
              resourceType: "availability",
              resourceId: "exc_99",
              result: "deleted",
              outcome: "allowed",
            }),
          ],
          { hasMore: false, nextCursor: null },
        ),
      );

    render(<AdminAuditPage />);

    expect(await screen.findByText("Mostrando 1 registro de auditoría")).toBeDefined();
    const loadMoreBtn = screen.getByRole("button", { name: "Cargar más" });
    fireEvent.click(loadMoreBtn);

    // Si falla la página siguiente, conserva la fila ya cargada y anuncia alerta.
    expect((await screen.findByRole("alert")).textContent).toContain(
      "No pudimos cargar más registros",
    );
    expect(screen.getByText("Reporte agregado exportado")).toBeDefined();

    // Al reintentar, carga la página 2 usando el cursor exacto y oculta Cargar más.
    fireEvent.click(screen.getByRole("button", { name: "Cargar más" }));
    expect(await screen.findByText("Excepción de disponibilidad eliminada")).toBeDefined();
    expect(screen.getByText("Mostrando 2 registros de auditoría")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Cargar más" })).toBeNull();

    expect(mocks.listAuditEvents).toHaveBeenLastCalledWith({
      limit: AUDIT_PAGE_LIMIT_DEFAULT,
      cursor: "1760538600000|1760538600000|audit-page-1",
      version: AUDIT_CONTRACT_VERSION,
    });
  });

  test("aplica filtros, valida fechas en cliente y permite limpiar filtros", async () => {
    mocks.listAuditEvents.mockResolvedValue(pageOf([sampleEntry()]));
    render(<AdminAuditPage />);
    await screen.findByText("Reporte agregado exportado");
    expect(mocks.listAuditEvents).toHaveBeenCalledTimes(1);

    // Fecha invertida: muestra alerta sin invocar al backend.
    fireEvent.change(screen.getByLabelText("Desde (AAAA-MM-DD)"), {
      target: { value: "2026-10-20" },
    });
    fireEvent.change(screen.getByLabelText("Hasta (AAAA-MM-DD)"), {
      target: { value: "2026-10-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    expect(screen.getByRole("alert").textContent).toContain("anterior");
    expect(mocks.listAuditEvents).toHaveBeenCalledTimes(1);

    // Periodo mayor a 366 días: muestra alerta sin invocar al backend.
    fireEvent.change(screen.getByLabelText("Desde (AAAA-MM-DD)"), {
      target: { value: "2025-01-01" },
    });
    fireEvent.change(screen.getByLabelText("Hasta (AAAA-MM-DD)"), {
      target: { value: "2026-06-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    expect(screen.getByRole("alert").textContent).toContain("366 días");
    expect(mocks.listAuditEvents).toHaveBeenCalledTimes(1);

    // Filtros válidos: envía todos los criterios seleccionados con cursor null.
    fireEvent.change(screen.getByLabelText("Desde (AAAA-MM-DD)"), {
      target: { value: "2026-10-01" },
    });
    fireEvent.change(screen.getByLabelText("Hasta (AAAA-MM-DD)"), {
      target: { value: "2026-10-31" },
    });
    fireEvent.change(screen.getByLabelText("Categoría"), { target: { value: "rejection" } });
    fireEvent.change(screen.getByLabelText("Recurso"), { target: { value: "audit_log" } });
    fireEvent.change(screen.getByLabelText("Desenlace"), { target: { value: "denied" } });
    fireEvent.change(screen.getByLabelText("Rol del actor"), { target: { value: "student" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));

    await waitFor(() => {
      expect(mocks.listAuditEvents).toHaveBeenCalledTimes(2);
    });
    expect(mocks.listAuditEvents).toHaveBeenLastCalledWith({
      from: "2026-10-01",
      to: "2026-10-31",
      category: "rejection",
      resourceType: "audit_log",
      outcome: "denied",
      actorRole: "student",
      limit: AUDIT_PAGE_LIMIT_DEFAULT,
      cursor: null,
      version: AUDIT_CONTRACT_VERSION,
    });

    // Limpiar filtros vuelve a consultar sin filtros.
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    await waitFor(() => {
      expect(mocks.listAuditEvents).toHaveBeenCalledTimes(3);
    });
    expect(mocks.listAuditEvents).toHaveBeenLastCalledWith({
      limit: AUDIT_PAGE_LIMIT_DEFAULT,
      cursor: null,
      version: AUDIT_CONTRACT_VERSION,
    });
  });

  test("permite continuar buscando en registros anteriores cuando un tramo acotado vuelve vacío con hasMore", async () => {
    mocks.listAuditEvents
      .mockResolvedValueOnce(
        pageOf([], {
          hasMore: true,
          nextCursor: "1760538600000|1760538600000|audit-tail-200",
        }),
      )
      .mockResolvedValueOnce(
        pageOf(
          [
            sampleEntry({
              id: "audit-older-match",
              action: "internal_note:read",
              category: "rejection",
              actorRole: "intern",
              resourceType: "internal_note",
              result: "denied",
              outcome: "denied",
            }),
          ],
          { hasMore: false, nextCursor: null },
        ),
      );

    render(<AdminAuditPage />);

    expect(
      await screen.findByText("No encontramos coincidencias en el tramo más reciente."),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Buscar en registros anteriores" }));

    expect(await screen.findByText("Consulta de nota interna")).toBeDefined();
    expect(mocks.listAuditEvents).toHaveBeenLastCalledWith({
      limit: AUDIT_PAGE_LIMIT_DEFAULT,
      cursor: "1760538600000|1760538600000|audit-tail-200",
      version: AUDIT_CONTRACT_VERSION,
    });
  });

  test("soporta casos límite de datos: IDs opacos de 128 caracteres y actor anónimo sin cuenta", async () => {
    const longResourceId = `res_${"a1b2c3d4".repeat(15)}1234`;
    expect(longResourceId).toHaveLength(128);
    const longActorId = `usr_${"z9y8x7w6".repeat(15)}5678`;
    expect(longActorId).toHaveLength(128);

    mocks.listAuditEvents.mockResolvedValue(
      pageOf([
        sampleEntry({
          id: "audit-long",
          action: "personal_data:exported",
          category: "export",
          actorId: longActorId,
          actorRole: "student",
          resourceType: "personal_data_export",
          resourceId: longResourceId,
          result: "succeeded",
          outcome: "allowed",
        }),
        sampleEntry({
          id: "audit-anon",
          action: "audit:read",
          category: "rejection",
          actorId: null,
          actorRole: "anonymous",
          resourceType: "audit_log",
          resourceId: null,
          result: "denied",
          outcome: "denied",
        }),
      ]),
    );

    render(<AdminAuditPage />);

    expect(await screen.findByText(longResourceId)).toBeDefined();
    expect(screen.getByText(longActorId)).toBeDefined();
    expect(screen.getByText("Sin cuenta vinculada")).toBeDefined();
    expect(screen.getByText("Sin referencia")).toBeDefined();
    expect(screen.getAllByText("Sin sesión o sin perfil").length).toBeGreaterThanOrEqual(2);
  });
});
