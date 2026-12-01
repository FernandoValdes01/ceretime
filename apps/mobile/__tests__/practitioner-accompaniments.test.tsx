import { act, renderHook, waitFor } from "@testing-library/react-native";
import { getFunctionName } from "convex/server";
import { AppState, type AppStateStatus } from "react-native";

import { api } from "../../../convex/_generated/api";
import { createConvexPractitionerAccompanimentReader } from "../src/infrastructure/convex-practitioner-accompaniment-reader";
import { useInternAccompaniment } from "../src/presentation/hooks/use-intern-accompaniment";
import { useInternAccompaniments } from "../src/presentation/hooks/use-intern-accompaniments";

import { INTERN_ACCESS_REVALIDATION_MS } from "../src/presentation/practicante/use-intern-access-revalidation";

const minimized = {
  _id: "accompaniments:1",
  status: "active",
  objective: "Apoyo en evaluaciones",
  view: "minimized",
};

// Un servidor mal configurado podría devolver la vista completa: el Practicante no debe conservarla.
const full = {
  ...minimized,
  _id: "accompaniments:2",
  studentId: "users:1",
  accessNeeds: "Tiempo adicional",
  referenceCode: "CER-7KQ2-M9XD",
  requestId: "requests:2",
  view: "full",
};

const deniedError = Object.assign(new Error("[Request ID] Server Error"), {
  data: { code: "unauthorized", message: "No autorizado" },
});

function setup() {
  const query = jest.fn();
  return { query, reader: createConvexPractitionerAccompanimentReader({ query } as never) };
}

describe("lector Convex de acompañamientos del Practicante", () => {
  test("recorre las páginas y entrega solo id, objetivo y estado", async () => {
    const { query, reader } = setup();
    query.mockImplementation(async (fn, args: { after?: string }) => {
      expect(getFunctionName(fn)).toBe(
        getFunctionName(api.presentation.accompaniments.listAssignedAccompaniments),
      );
      return args.after === undefined
        ? { items: [minimized], hasMore: true, lastId: "accompaniments:1" }
        : { items: [full], hasMore: false, lastId: null };
    });

    const accompaniments = await reader.readAssignedAccompaniments("practicante@uct.cl");

    expect(accompaniments).toEqual([
      {
        id: "accompaniments:1",
        objective: "Apoyo en evaluaciones",
        status: "active",
        view: "minimized",
      },
      {
        id: "accompaniments:2",
        objective: "Apoyo en evaluaciones",
        status: "active",
        view: "minimized",
      },
    ]);
    expect(accompaniments[1]).not.toHaveProperty("accessNeeds");
    expect(accompaniments[1]).not.toHaveProperty("referenceCode");
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][1]).toEqual(expect.objectContaining({ after: "accompaniments:1" }));
  });

  test("sin asignaciones devuelve una lista vacía", async () => {
    const { query, reader } = setup();
    query.mockResolvedValue({ items: [], hasMore: false, lastId: null });

    await expect(reader.readAssignedAccompaniments("practicante@uct.cl")).resolves.toEqual([]);
  });

  test("el detalle pide solo el ID recibido y no envía la identidad de la app", async () => {
    const { query, reader } = setup();
    query.mockResolvedValueOnce(full).mockResolvedValueOnce({
      items: [
        { view: "professional", internalNote: "privada" },
        {
          view: "minimized",
          appointmentId: "appointment-1",
          appointmentStartsAt: 1000,
          agreements: [{ description: "Acuerdo" }],
          tasks: [],
          nextSteps: "Próximo paso",
        },
      ],
      hasMore: false,
      nextCursor: null,
    });

    const detail = await reader.readAssignedAccompaniment("otra-cuenta@uct.cl", "accompaniments:2");

    expect(detail).toEqual({
      id: "accompaniments:2",
      followUp: [
        {
          appointmentId: "appointment-1",
          appointmentStartsAt: 1000,
          agreements: [{ description: "Acuerdo" }],
          tasks: [],
          nextSteps: "Próximo paso",
        },
      ],
      objective: "Apoyo en evaluaciones",
      status: "active",
      view: "minimized",
    });
    expect(query).toHaveBeenCalledWith(api.presentation.accompaniments.getAccompaniment, {
      accompanimentId: "accompaniments:2",
    });
  });

  test("retira el detalle abierto cuando Convex confirma que se revocó la asignación", async () => {
    const previousState = AppState.currentState;
    AppState.currentState = "active";
    jest.useFakeTimers();

    try {
      const { query, reader } = setup();
      query
        .mockResolvedValueOnce(minimized)
        .mockResolvedValueOnce({ items: [], hasMore: false, nextCursor: null })
        .mockRejectedValueOnce(deniedError);

      const { result } = renderHook(() =>
        useInternAccompaniment(reader, "practicante@uct.cl", minimized._id),
      );
      await act(async () => {});
      expect(result.current.status).toBe("success");

      await act(async () => {
        jest.advanceTimersByTime(INTERN_ACCESS_REVALIDATION_MS);
      });

      expect(query).toHaveBeenCalledTimes(3);
      expect(query.mock.calls[2]).toEqual(query.mock.calls[0]);
      expect(result.current.status).toBe("access-denied");
      expect(result.current.data).toBeNull();
    } finally {
      AppState.currentState = previousState;
      jest.useRealTimers();
    }
  });

  test("conserva el detalle durante un fallo transitorio y vuelve a comprobar el acceso", async () => {
    const previousState = AppState.currentState;
    AppState.currentState = "active";
    jest.useFakeTimers();

    try {
      const { query, reader } = setup();
      let rejectRefresh!: (error: unknown) => void;
      query
        .mockResolvedValueOnce(minimized)
        .mockResolvedValueOnce({ items: [], hasMore: false, nextCursor: null })
        .mockImplementationOnce(() => new Promise((_resolve, reject) => (rejectRefresh = reject)))
        .mockRejectedValueOnce(deniedError);
      const { result } = renderHook(() =>
        useInternAccompaniment(reader, "practicante@uct.cl", minimized._id),
      );
      await act(async () => {});
      await act(async () => jest.advanceTimersByTime(INTERN_ACCESS_REVALIDATION_MS));
      expect(result.current.status).toBe("success");
      await act(async () => rejectRefresh(new Error("Sin conexión")));
      expect(result.current.data?.id).toBe(minimized._id);
      await act(async () => jest.advanceTimersByTime(INTERN_ACCESS_REVALIDATION_MS));
      expect(query).toHaveBeenCalledTimes(4);
      expect(result.current.status).toBe("access-denied");
      expect(result.current.data).toBeNull();
    } finally {
      AppState.currentState = previousState;
      jest.useRealTimers();
    }
  });

  test("retira la última asignación del listado al volver a primer plano", async () => {
    const { query, reader } = setup();
    query
      .mockResolvedValueOnce({ items: [minimized], hasMore: false, lastId: null })
      .mockResolvedValueOnce({ items: [], hasMore: false, lastId: null });
    const listeners: ((state: AppStateStatus) => void)[] = [];
    const remove = jest.fn();
    const subscribe = jest.spyOn(AppState, "addEventListener");
    const presetImplementation = subscribe.getMockImplementation();
    subscribe.mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove };
    });

    try {
      const { result, unmount } = renderHook(() =>
        useInternAccompaniments(reader, "practicante@uct.cl"),
      );
      await waitFor(() => expect(result.current.status).toBe("success"));

      expect(listeners).toHaveLength(1);
      await act(async () => listeners[0]!("active"));

      expect(result.current.status).toBe("empty");
      expect(result.current.data).toEqual([]);
      unmount();
      expect(remove).toHaveBeenCalled();
    } finally {
      subscribe.mockImplementation(presetImplementation!);
    }
  });

  test("una sesión denegada no muestra elementos en el listado", async () => {
    const { query, reader } = setup();
    query.mockRejectedValue(deniedError);

    const { result } = renderHook(() => useInternAccompaniments(reader, "practicante@uct.cl"));

    await waitFor(() => expect(result.current.status).toBe("access-denied"));
    expect(result.current.data).toEqual([]);
  });

  test("un fallo de red del listado se distingue del acceso denegado", async () => {
    const { query, reader } = setup();
    query.mockRejectedValue(new Error("network"));

    const { result } = renderHook(() => useInternAccompaniments(reader, "practicante@uct.cl"));

    await waitFor(() => expect(result.current.status).toBe("error"));
  });
});
