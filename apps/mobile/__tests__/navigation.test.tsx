import { loginAs } from "./fixtures/router-dependencies";
import path from "node:path";
import { router } from "expo-router";
import { act, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

const appDirectory = path.resolve(__dirname, "../app");
const roleCases = [
  ["Estudiante", "/estudiante", "Inicio de Estudiante"],
  ["Profesional", "/profesional", "Jueves, 5 de noviembre"],
  ["Practicante", "/practicante/asignaciones", "Acompañamientos asignados"],
  ["Administrador", "/administrador", "Inicio de Administrador"],
] as const;

describe("Navegación principal", () => {
  test("el arranque sin sesión muestra el selector de roles", async () => {
    const navigation = renderRouter(appDirectory);
    expect(await screen.findByText("Ingresa a CERETI")).toBeOnTheScreen();
    expect(navigation.getPathname()).toBe("/login");
  });

  test.each(roleCases)(
    "%s puede entrar y salir sin conservar historial protegido",
    async (label, href, title) => {
      const navigation = renderRouter(appDirectory);
      await loginAs(`${label}`);
      await waitFor(() => expect(screen.getByText(title)).toBeOnTheScreen());
      expect(navigation.getPathname()).toBe(href);

      await act(async () => {
        fireEvent.press(screen.getByRole("button", { name: "Cerrar sesión" }));
        await Promise.resolve();
      });
      await waitFor(() => expect(screen.getByText("Ingresa a CERETI")).toBeOnTheScreen());
      expect(navigation.getPathname()).toBe("/login");
      expect(router.canGoBack()).toBe(false);
    },
  );

  test.each(roleCases)("%s abre el centro común desde el header", async (label) => {
    const navigation = renderRouter(appDirectory);
    await loginAs(`${label}`);
    const preferencesButton = await screen.findByRole("button", {
      name: "Preferencias de accesibilidad",
    });
    await act(async () => {
      fireEvent.press(preferencesButton);
      await Promise.resolve();
    });

    expect(await screen.findByText("Preferencias de accesibilidad")).toBeOnTheScreen();
    expect(navigation.getPathname()).toBe("/preferencias");
    expect(screen.queryByRole("button", { name: "Preferencias de accesibilidad" })).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    await waitFor(() => expect(navigation.getPathname()).not.toBe("/preferencias"));
    expect(navigation.getPathname()).toBe(roleCases.find(([role]) => role === label)?.[1]);
  });

  test("una ruta directa al centro de preferencias sin sesión vuelve al acceso", async () => {
    const navigation = renderRouter(appDirectory, { initialUrl: "/preferencias" });
    expect(await screen.findByText("Ingresa a CERETI")).toBeOnTheScreen();
    expect(navigation.getPathname()).toBe("/login");
  });

  test.each(roleCases)(
    "un enlace directo a %s sin sesión vuelve al acceso",
    async (_label, href) => {
      const navigation = renderRouter(appDirectory, { initialUrl: href });
      expect(await screen.findByText("Ingresa a CERETI")).toBeOnTheScreen();
      expect(navigation.getPathname()).toBe("/login");
    },
  );

  test.each(roleCases)(
    "%s no puede navegar a las entradas de los otros roles",
    async (label, href, title) => {
      const navigation = renderRouter(appDirectory);
      await loginAs(`${label}`);
      await waitFor(() => expect(screen.getByText(title)).toBeOnTheScreen());

      for (const [, otherHref, otherTitle] of roleCases) {
        if (otherHref === href) continue;
        await act(async () => {
          router.push(otherHref);
          await Promise.resolve();
        });
        await waitFor(() => expect(navigation.getPathname()).toBe(href));
        expect(screen.getByText("Acceso denegado")).toBeOnTheScreen();
        expect(screen.queryByText(otherTitle)).not.toBeOnTheScreen();
      }
    },
  );

  test.each([
    ["Estudiante", ["Inicio", "Solicitudes", "Horarios"]],
    ["Profesional", ["Agenda", "Solicitudes", "Acompañamientos"]],
    ["Administrador", ["Inicio", "Usuarios"]],
  ] as const)("%s anuncia nombre, pestaña y posición en iOS", async (role, labels) => {
    renderRouter(appDirectory);
    await loginAs(`${role}`);
    expect(screen.queryByRole("tab", { name: /Perfil/ })).not.toBeOnTheScreen();
    for (const [index, label] of labels.entries()) {
      expect(
        await screen.findByLabelText(`${label}, pestaña, ${index + 1} de ${labels.length}`),
      ).toBeOnTheScreen();
    }
  });

  test("la campana abre la bandeja de avisos", async () => {
    const navigation = renderRouter(appDirectory);
    await loginAs("Estudiante");

    fireEvent.press(await screen.findByRole("button", { name: "Avisos" }));

    expect(await screen.findByText("Todavía no tienes avisos.")).toBeOnTheScreen();
    expect(navigation.getPathname()).toBe("/avisos");
  });

  test("las pestañas conservan nombres completos y permiten abrir los acompañamientos", async () => {
    const navigation = renderRouter(appDirectory);
    await loginAs("Profesional");
    expect(await screen.findByText("Solicitudes")).toBeOnTheScreen();
    fireEvent.press(screen.getByLabelText("Acompañamientos, pestaña, 3 de 3"));
    expect(await screen.findByText("Camila Muñoz")).toBeOnTheScreen();
    expect(navigation.getPathname()).toBe("/profesional/acompanamientos");
  });

  test("el Profesional abre el detalle de una atención desde la agenda", async () => {
    const navigation = renderRouter(appDirectory);
    await loginAs("Profesional");
    fireEvent.press(
      await screen.findByRole("button", { name: "Martín Gómez, Seguimiento, 09:00" }),
    );

    expect(
      await screen.findByText("Revisión del avance del acompañamiento y próximos acuerdos."),
    ).toBeOnTheScreen();
    expect(navigation.getPathname()).toBe("/profesional/appointment-martin-gomez");
    expect(screen.getByText("09:00 - 10:00")).toBeOnTheScreen();
  });

  test("una dirección inexistente ofrece volver al acceso", async () => {
    const navigation = renderRouter(appDirectory, { initialUrl: "/no-existe" });
    expect(await screen.findByRole("header", { name: "Página no encontrada" })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Volver al inicio" }));
    expect(await screen.findByText("Ingresa a CERETI")).toBeOnTheScreen();
    expect(navigation.getPathname()).toBe("/login");
  });
});
