import { loginAs } from "./fixtures/router-dependencies";
import path from "node:path";
import { router } from "expo-router";
import { act, render } from "@testing-library/react-native";
import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import type { ProfessionalAccompaniment } from "../src/domain/professional-accompaniment-models";
import { ProfessionalAccompanimentsContent } from "../src/presentation/profesional/professional-accompaniments-screen";
import { ProfessionalAccompanimentDetailContent } from "../src/presentation/profesional/professional-accompaniment-detail-screen";

const appDirectory = path.resolve(__dirname, "../app");

const accompaniment: ProfessionalAccompaniment = {
  id: "assigned-professional-1",
  studentName: "Camila Muñoz",
  objective: "Coordinar apoyos para participar en las evaluaciones del semestre.",
  status: "active",
};

describe("pantalla de acompañamientos del Profesional", () => {
  test("muestra sólo los datos mínimos y convierte toda la tarjeta en navegación", () => {
    render(
      <ProfessionalAccompanimentsContent
        status="success"
        data={[accompaniment]}
        error={null}
        reload={jest.fn()}
      />,
    );

    expect(screen.getByText(accompaniment.studentName)).toBeOnTheScreen();
    expect(screen.getByText(accompaniment.objective)).toBeOnTheScreen();
    expect(screen.getByText("Activo")).toBeOnTheScreen();
    expect(screen.queryByText("Acompañamientos autorizados")).not.toBeOnTheScreen();
    expect(
      screen.queryByText("Consulta los acompañamientos que tienes autorizados y abre su detalle."),
    ).not.toBeOnTheScreen();
    expect(
      screen.getByRole("button", {
        name: "Acompañamiento de Camila Muñoz. Estado: Activo. Coordinar apoyos para participar en las evaluaciones del semestre.",
      }),
    ).toBeOnTheScreen();
    expect(screen.queryByText("accessNeeds")).not.toBeOnTheScreen();
    expect(screen.queryByText("studentId")).not.toBeOnTheScreen();
  });

  test("muestra carga, error con reintento y vacío", () => {
    const reload = jest.fn();
    const { rerender } = render(
      <ProfessionalAccompanimentsContent status="loading" data={[]} error={null} reload={reload} />,
    );
    expect(screen.getByText("Cargando acompañamientos…")).toBeOnTheScreen();

    rerender(
      <ProfessionalAccompanimentsContent
        status="error"
        data={[]}
        error={new Error("Falla de prueba")}
        reload={reload}
      />,
    );
    expect(screen.getByText("Falla de prueba")).toBeOnTheScreen();
    const listRetry = screen.getByRole("button", { name: "Reintentar" });
    expect(listRetry).toHaveStyle({ backgroundColor: "#087D70", minHeight: 44 });
    fireEvent.press(listRetry);
    expect(reload).toHaveBeenCalledTimes(1);

    rerender(
      <ProfessionalAccompanimentsContent status="empty" data={[]} error={null} reload={reload} />,
    );
    expect(screen.getByText("No tienes acompañamientos autorizados")).toBeOnTheScreen();
  });

  test("muestra carga, error y acceso denegado en el detalle", () => {
    const reload = jest.fn();
    const onBack = jest.fn();
    const { rerender } = render(
      <ProfessionalAccompanimentDetailContent
        status="loading"
        data={null}
        error={null}
        reload={reload}
        onBack={onBack}
      />,
    );
    expect(screen.getByText("Cargando acompañamiento…")).toBeOnTheScreen();

    rerender(
      <ProfessionalAccompanimentDetailContent
        status="error"
        data={null}
        error={new Error("Falla de detalle")}
        reload={reload}
        onBack={onBack}
      />,
    );
    expect(screen.getByText("Falla de detalle")).toBeOnTheScreen();
    const detailRetry = screen.getByRole("button", { name: "Reintentar carga del acompañamiento" });
    expect(detailRetry).toHaveStyle({ backgroundColor: "#087D70", minHeight: 44 });
    fireEvent.press(detailRetry);
    expect(reload).toHaveBeenCalledTimes(1);

    rerender(
      <ProfessionalAccompanimentDetailContent
        status="access-denied"
        data={null}
        error={null}
        reload={reload}
        onBack={onBack}
      />,
    );
    expect(screen.getByText("Acceso denegado")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Volver a acompañamientos" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test("permite navegar desde el listado al detalle autorizado", async () => {
    const navigation = renderRouter(appDirectory);
    await loginAs("Profesional");

    await act(async () => {
      router.push("/profesional/acompanamientos");
      await Promise.resolve();
    });

    expect(await screen.findByRole("header", { name: "Acompañamientos" })).toBeOnTheScreen();
    fireEvent.press(
      screen.getByRole("button", {
        name: "Acompañamiento de Camila Muñoz. Estado: Activo. Coordinar apoyos para participar en las evaluaciones del semestre.",
      }),
    );

    await waitFor(() =>
      expect(navigation.getPathname()).toBe("/profesional/acompanamientos/ACO-PRO-001"),
    );
    expect(await screen.findByText("Detalle del acompañamiento")).toBeOnTheScreen();
    expect(screen.getByText("Camila Muñoz")).toBeOnTheScreen();
    expect(
      screen.getByText("Coordinar apoyos para participar en las evaluaciones del semestre."),
    ).toBeOnTheScreen();
    expect(screen.getByText("Activo")).toBeOnTheScreen();
    expect(screen.queryByText("ACO-PRO-001")).not.toBeOnTheScreen();

    fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    await waitFor(() => expect(navigation.getPathname()).toBe("/profesional/acompanamientos"));
  });

  test("deniega enlaces directos a acompañamientos ajenos o inexistentes", async () => {
    const navigation = renderRouter(appDirectory);
    await loginAs("Profesional");

    await act(async () => {
      router.push({
        pathname: "/profesional/acompanamientos/[accompanimentId]",
        params: { accompanimentId: "ACO-OTRO-PROFESIONAL-001" },
      });
      await Promise.resolve();
    });
    expect(await screen.findByText("No puedes acceder a este acompañamiento.")).toBeOnTheScreen();
    expect(navigation.getPathname()).toBe("/profesional/acompanamientos/ACO-OTRO-PROFESIONAL-001");
  });
});
