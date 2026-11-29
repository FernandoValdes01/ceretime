// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type {
  AgendaSlot,
  SlotModalityFilter,
  SlotSearchResult,
} from "../../application/agenda/agenda-port.ts";
import { useSlotSearch } from "./schedule-search-data.ts";

/**
 * Lectura de horarios (TI2-101): reintentar vuelve a carga, cambiar la
 * modalidad filtra lo ya cargado y la página siguiente se pide solo con
 * «Ver más horarios» (TI4-70).
 *
 * Se controla el adaptador con promesas pendientes para observar las
 * transiciones sin depender del tiempo real. Los datos son ficticios.
 */

type Busqueda = {
  cursor: string | undefined;
  resolve: (value: SlotSearchResult) => void;
  reject: (error: Error) => void;
};

type BuscarCupos = (cursor?: string) => Promise<SlotSearchResult>;

const mocks = vi.hoisted(() => ({
  searchSlots: (() => Promise.resolve({ status: "empty" })) as BuscarCupos,
}));

vi.mock("../../infrastructure/convex/convex-client", () => ({ convexClient: {} }));

vi.mock("../../infrastructure/agenda/convex-agenda-adapter.ts", () => ({
  createConvexAgendaAdapter: () => ({
    searchSlots: (_filter: unknown, cursor?: string) => mocks.searchSlots(cursor),
  }),
}));

function respuestasControladas() {
  const pendientes: Busqueda[] = [];
  mocks.searchSlots = (cursor?: string) => {
    let resolve!: (value: SlotSearchResult) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<SlotSearchResult>((next, fail) => {
      resolve = next;
      reject = fail;
    });
    pendientes.push({ cursor, resolve, reject });
    return promise;
  };
  return pendientes;
}

beforeEach(() => {
  mocks.searchSlots = () => Promise.resolve({ status: "empty" });
});

afterEach(() => {
  cleanup();
});

const enLinea: AgendaSlot = {
  id: "cupo-1",
  professionalId: "pro-1",
  date: "2026-11-09",
  startAt: 1,
  endAt: 2,
  modality: "online",
};
const presencial: AgendaSlot = {
  ...enLinea,
  id: "cupo-2",
  startAt: 3,
  endAt: 4,
  modality: "inPerson",
};

describe("useSlotSearch (TI2-101)", () => {
  test("cambiar de modalidad filtra lo cargado sin volver a buscar", async () => {
    const pendientes = respuestasControladas();
    const { result, rerender } = renderHook(
      ({ modality }: { modality: SlotModalityFilter }) => useSlotSearch(modality, 0),
      { initialProps: { modality: "all" } },
    );

    expect(result.current.result).toBeUndefined();

    await act(async () => {
      pendientes[0].resolve({ status: "ok", slots: [enLinea] });
    });
    expect(result.current.result).toEqual({ status: "ok", slots: [enLinea] });

    rerender({ modality: "inPerson" });
    expect(result.current.result).toEqual({ status: "empty" });

    rerender({ modality: "online" });
    expect(result.current.result).toEqual({ status: "ok", slots: [enLinea] });

    expect(pendientes).toHaveLength(1);
  });

  test("reintentar vuelve a carga antes de la respuesta nueva", async () => {
    const pendientes = respuestasControladas();
    const { result, rerender } = renderHook(
      ({ attempt }: { attempt: number }) => useSlotSearch("all", attempt),
      { initialProps: { attempt: 0 } },
    );

    await act(async () => {
      pendientes[0].resolve({
        status: "error",
        message: "No pudimos cargar los horarios. Inténtalo de nuevo.",
      });
    });
    expect(result.current.result).toMatchObject({ status: "error" });

    rerender({ attempt: 1 });

    expect(result.current.result).toBeUndefined();

    await act(async () => {
      pendientes[1].resolve({ status: "ok", slots: [] });
    });
    expect(result.current.result).toEqual({ status: "ok", slots: [] });
  });

  test("TI4-70: una sola consulta hasta pedir más; «Ver más» agrega sin perder lo cargado", async () => {
    const pendientes = respuestasControladas();
    const { result } = renderHook(() => useSlotSearch("all", 0));

    await act(async () => {
      pendientes[0].resolve({ status: "ok", slots: [enLinea], nextCursor: "c2" });
    });
    expect(pendientes).toHaveLength(1);
    expect(result.current.canLoadMore).toBe(true);

    act(() => result.current.loadMore());
    expect(result.current.loadingMore).toBe(true);
    expect(pendientes.map((pedida) => pedida.cursor)).toEqual([undefined, "c2"]);

    await act(async () => {
      pendientes[1].resolve({ status: "ok", slots: [presencial] });
    });
    expect(result.current.result).toEqual({ status: "ok", slots: [enLinea, presencial] });
    expect(result.current.canLoadMore).toBe(false);
    expect(result.current.loadingMore).toBe(false);
  });

  test("TI4-70: si falla la página siguiente conserva los cupos y permite pedirla de nuevo", async () => {
    const pendientes = respuestasControladas();
    const { result } = renderHook(() => useSlotSearch("all", 0));

    await act(async () => {
      pendientes[0].resolve({ status: "ok", slots: [enLinea], nextCursor: "c2" });
    });
    act(() => result.current.loadMore());
    await act(async () => {
      pendientes[1].reject(new Error("caída de red"));
    });

    expect(result.current.result).toEqual({ status: "ok", slots: [enLinea], nextCursor: "c2" });
    expect(result.current.moreError).toBe("No pudimos cargar más horarios. Inténtalo de nuevo.");
    expect(result.current.canLoadMore).toBe(true);

    act(() => result.current.loadMore());
    expect(pendientes.map((pedida) => pedida.cursor)).toEqual([undefined, "c2", "c2"]);
    expect(result.current.moreError).toBeNull();
  });

  test("TI4-70: con una modalidad sin cupos cargados y más páginas, no es vacío", async () => {
    const pendientes = respuestasControladas();
    const { result } = renderHook(() => useSlotSearch("inPerson", 0));

    await act(async () => {
      pendientes[0].resolve({ status: "ok", slots: [enLinea], nextCursor: "c2" });
    });

    expect(result.current.result).toEqual({ status: "ok", slots: [], nextCursor: "c2" });
  });
});
