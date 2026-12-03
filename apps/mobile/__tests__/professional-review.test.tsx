import { loginAs, receivedRequest, reviewStarted } from "./fixtures/router-dependencies";
import { act, renderHook } from "@testing-library/react-native";
import { router } from "expo-router";
import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import path from "node:path";
import { AccessibilityInfo } from "react-native";

import { mobileDependencies } from "../src/composition/mobile-dependencies";
import {
  professionalRequestActionsFor,
  type ProfessionalRequest,
} from "../src/domain/professional-review-models";
import type { ProfessionalReviewPort } from "../src/application/professional-review-port";
import { useProfessionalReview } from "../src/presentation/hooks/use-professional-review";
import { formatAvailability } from "../src/presentation/profesional/professional-request-detail-screen";
import { getNoActionMessage } from "../src/presentation/profesional/professional-requests-screen";

const appDirectory = path.resolve(__dirname, "../app");

function mountReview(port: ProfessionalReviewPort) {
  const { result, unmount } = renderHook(() => useProfessionalReview(port));
  return { unmount, getState: () => result.current };
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("revisión profesional", () => {
  test("presenta los días y el rango horario de disponibilidad", () => {
    expect(
      formatAvailability({
        preferredWeekdays: [2, 4],
        preferredTimeRange: { from: "10:00", to: "13:00" },
      }),
    ).toBe("Martes, Jueves · 10:00 a 13:00");
  });

  test.each([
    ["received", ["startReview"], []],
    ["under_review", [], ["requestInformation", "accept"]],
    ["awaiting_information_or_acceptance", [], ["accept"]],
    ["accepted", [], []],
    ["referred", [], []],
    ["closed_without_accompaniment", [], []],
    ["cancelled", [], []],
  ] as const)("en %s ofrece las acciones que el dominio permite", (status, open, authorized) => {
    expect(professionalRequestActionsFor("open", status)).toEqual(open);
    expect(professionalRequestActionsFor("authorized", status)).toEqual(authorized);
  });

  test("expone carga, vacío y feedback de acción", async () => {
    let resolveRead!: (requests: readonly ProfessionalRequest[]) => void;
    const pendingRead = new Promise<readonly ProfessionalRequest[]>((resolve) => {
      resolveRead = resolve;
    });
    const port: ProfessionalReviewPort = {
      readProfessionalRequests: () => pendingRead,
      performProfessionalRequestAction: jest.fn().mockResolvedValue(reviewStarted),
    };
    const mounted = mountReview(port);

    expect(mounted.getState().status).toBe("loading");
    await act(async () => {
      resolveRead([receivedRequest]);
      await pendingRead;
    });
    expect(mounted.getState().status).toBe("success");

    await act(async () => {
      await mounted.getState().performAction("SOL-PRO-001", "startReview");
    });
    expect(mounted.getState().getRequestFeedback("SOL-PRO-001").status).toBe("success");
    act(() => mounted.unmount());

    const emptyPort: ProfessionalReviewPort = {
      readProfessionalRequests: async () => [],
      performProfessionalRequestAction: jest.fn().mockResolvedValue(reviewStarted),
    };
    const emptyMounted = mountReview(emptyPort);
    await settle();
    expect(emptyMounted.getState().status).toBe("empty");
    act(() => emptyMounted.unmount());
  });

  test("un recibo parcial conserva los datos que la solicitud ya mostraba", async () => {
    const previous: ProfessionalRequest = {
      id: "SOL-PRO-010",
      studentId: "students:1",
      status: "awaiting_information_or_acceptance",
      createdAt: "2026-11-02T10:00:00.000Z",
      accessNeeds: "Intérprete de lengua de señas",
      availableActions: ["accept"],
    };
    const port: ProfessionalReviewPort = {
      readProfessionalRequests: async () => [previous],
      performProfessionalRequestAction: async (_requestId, action) => ({
        action,
        message: "La solicitud fue aceptada y abrió un acompañamiento.",
        request: { id: previous.id, status: "accepted", availableActions: [] },
      }),
    };
    const mounted = mountReview(port);
    await settle();

    await act(async () => {
      await mounted.getState().performAction(previous.id, "accept", { objective: "Apoyo" });
    });

    expect(mounted.getState().requests[0]).toEqual({
      ...previous,
      status: "accepted",
      availableActions: [],
    });
    act(() => mounted.unmount());
  });

  test("muestra error de lectura y permite reintentar", async () => {
    let attempts = 0;
    const failure = new Error("Falla de lectura");
    const port: ProfessionalReviewPort = {
      readProfessionalRequests: () => {
        attempts += 1;
        return attempts === 1 ? Promise.reject(failure) : Promise.resolve([receivedRequest]);
      },
      performProfessionalRequestAction: jest.fn().mockResolvedValue(reviewStarted),
    };
    const mounted = mountReview(port);

    await act(async () => {
      await Promise.resolve();
    });
    expect(mounted.getState().status).toBe("error");
    expect(mounted.getState().error).toEqual(
      new Error("No pudimos cargar las solicitudes del Profesional. Intenta nuevamente."),
    );

    act(() => mounted.getState().reload());
    expect(mounted.getState().status).toBe("loading");
    await settle();
    expect(mounted.getState().status).toBe("success");
    act(() => mounted.unmount());
  });

  test("abre el detalle de una solicitud recibida y registra que comienza la revisión", async () => {
    const focusEvent = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    const port = mobileDependencies.professionalReviewPort;
    const performAction = jest.spyOn(port, "performProfessionalRequestAction");
    let finishAction!: () => void;
    const pendingAction = new Promise<void>((resolve) => {
      finishAction = resolve;
    });
    performAction
      .mockImplementationOnce(async () => {
        await pendingAction;
        return reviewStarted;
      })
      .mockResolvedValueOnce({
        action: "requestInformation",
        message: "Se solicitó información.",
        request: {
          ...receivedRequest,
          status: "awaiting_information_or_acceptance",
          availableActions: ["accept"],
        },
      })
      .mockResolvedValueOnce({
        action: "accept",
        message: "La solicitud fue aceptada.",
        request: {
          ...receivedRequest,
          status: "accepted",
          availableActions: [],
          accompaniment: {
            id: "ACO-SOL-PRO-001",
            requestId: receivedRequest.id,
            status: "active",
            objective: "Participar en clases",
            accessNeeds: "Material digital accesible",
          },
        },
      });
    const navigation = renderRouter(appDirectory);
    await loginAs("Profesional");
    await waitFor(() => expect(screen.getByText("Jueves, 5 de noviembre")).toBeOnTheScreen());
    await act(async () => {
      router.push("/profesional/estudiantes");
      await Promise.resolve();
    });

    expect(await screen.findByRole("header", { name: "Solicitudes" })).toBeOnTheScreen();
    expect(screen.queryByText("Solicitudes asignadas")).not.toBeOnTheScreen();
    expect(
      screen.queryByText("Revisa las solicitudes asignadas y registra el siguiente paso."),
    ).not.toBeOnTheScreen();
    expect(screen.queryByText("Acciones disponibles")).not.toBeOnTheScreen();

    const requestCard = screen.getByRole("button", {
      name: "Solicitud SOL-PRO-001 de Estudiante. Estado: Recibida.",
    });
    expect(screen.queryByText("Ver detalle")).not.toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Poner en revisión" })).not.toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Aceptar solicitud" })).not.toBeOnTheScreen();

    fireEvent.press(requestCard);
    expect(await screen.findByRole("header", { name: "Detalle de solicitud" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Poner en revisión" })).toBeOnTheScreen();
    expect(navigation.getPathname()).toBe("/profesional/estudiantes/SOL-PRO-001");

    fireEvent.press(screen.getByRole("button", { name: "Poner en revisión" }));
    const busyAction = screen.getByRole("button", { name: "Poner en revisión" });
    expect(busyAction).toBeDisabled();
    expect(busyAction.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    expect(screen.getByText("Poner en revisión")).toBeOnTheScreen();
    finishAction();
    expect(await screen.findByText("En revisión")).toBeOnTheScreen();
    const reviewSuccess = await screen.findByTestId("professional-review-success");
    expect(reviewSuccess.props.accessible).toBe(true);
    expect(reviewSuccess.props.accessibilityLabel).toMatch(/revisión/i);
    expect(focusEvent).toHaveBeenCalledWith(expect.anything(), "focus");
    expect(screen.getByRole("button", { name: "Esperar información" })).toBeDisabled();
    expect(screen.getByText("Motivo para pedir información")).toHaveStyle({ fontSize: 16 });
    expect(screen.getByLabelText("Motivo para pedir información")).toHaveStyle({
      borderColor: "#5A5A5A",
      borderWidth: 1,
      fontSize: 16,
      lineHeight: 26,
    });
    fireEvent.changeText(
      screen.getByLabelText("Motivo para pedir información"),
      "Necesitamos un dato de acceso",
    );
    expect(screen.getByText("Motivo para pedir información")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Esperar información" }));
    expect(await screen.findByText("Esperando información o aceptación")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Aceptar solicitud" })).toBeDisabled();
    expect(screen.getByText("Objetivo del acompañamiento")).toBeOnTheScreen();
    fireEvent.changeText(
      screen.getByLabelText("Objetivo del acompañamiento"),
      "Acordar apoyos accesibles",
    );
    expect(screen.getByText("Objetivo del acompañamiento")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Aceptar solicitud" }));
    expect(await screen.findByText("Acompañamiento abierto")).toBeOnTheScreen();
    expect(screen.getByText("ACO-SOL-PRO-001")).toBeOnTheScreen();
    focusEvent.mockRestore();
    performAction.mockRestore();
  });

  test.each([
    ["accepted", "Solicitud aceptada; el acompañamiento puede continuar."],
    ["referred", "Solicitud derivada; queda pendiente del contacto y aceptación del estudiante."],
    ["closed_without_accompaniment", "Solicitud cerrada sin acompañamiento."],
    ["cancelled", "Solicitud cancelada."],
  ] as const)("describe correctamente el estado %s sin acciones", (status, message) => {
    expect(getNoActionMessage(status)).toBe(message);
  });
});
