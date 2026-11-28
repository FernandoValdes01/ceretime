import type { AdministratorAccountsPort } from "@/application/administrator-accounts-port";
import { mobileDependencies } from "@/composition/mobile-dependencies";
import { createDemoAdministratorAccountsAdapter } from "@/infrastructure/demo-administrator-accounts-adapter";
import { useAdministratorAccount } from "@/presentation/hooks/use-administrator-accounts";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import {
  act as routerAct,
  fireEvent,
  renderRouter,
  screen,
  waitFor as routerWaitFor,
} from "expo-router/testing-library";
import path from "node:path";

const appDirectory = path.resolve(__dirname, "../app");

async function openAccounts() {
  const navigation = renderRouter(appDirectory);
  fireEvent.press(await screen.findByRole("button", { name: "Entrar como Administrador" }));
  fireEvent.press(await screen.findByRole("button", { name: "Abrir cuentas de personal" }));
  await screen.findByRole("header", { name: "Cuentas de personal" });
  return navigation;
}

describe("cuentas de personal del Administrador", () => {
  test("una cuenta pendiente se habilita y el detalle muestra el nuevo estado desde el servidor", async () => {
    const navigation = await openAccounts();

    fireEvent.press(await screen.findByRole("button", { name: /Alex Rojas/ }));
    expect(await screen.findByLabelText("Estado: Pendiente")).toBeOnTheScreen();
    expect(navigation.getPathname()).toBe("/administrador/usuarios/staff-account-professional-1");

    fireEvent.press(screen.getByRole("button", { name: "Habilitar cuenta" }));

    expect(await screen.findByText("La cuenta quedó habilitada.")).toBeOnTheScreen();
    expect(await screen.findByLabelText("Estado: Habilitada")).toBeOnTheScreen();
    expect(screen.getByText(/Habilitada el .* por Laura Núñez/)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Revocar acceso" })).toBeOnTheScreen();
  });

  test("la revocación guarda el motivo en el historial y deja habilitar de nuevo", async () => {
    await openAccounts();

    fireEvent.press(await screen.findByRole("button", { name: /Valentina Rojas/ }));
    fireEvent.press(await screen.findByRole("button", { name: "Revocar acceso" }));
    fireEvent.changeText(screen.getByLabelText("Motivo de la revocación"), "Término del convenio");
    fireEvent.press(screen.getByRole("button", { name: "Confirmar revocación" }));

    expect(await screen.findByText("La cuenta quedó revocada.")).toBeOnTheScreen();
    expect(await screen.findByLabelText("Estado: Revocada")).toBeOnTheScreen();
    expect(screen.getByText("Motivo: Término del convenio")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Habilitar de nuevo" })).toBeOnTheScreen();
  });

  test("revocar la propia cuenta se rechaza con su motivo y la cuenta no cambia", async () => {
    await openAccounts();

    fireEvent.press(screen.getByRole("button", { name: "Administradores" }));
    fireEvent.press(await screen.findByRole("button", { name: /Laura Núñez/ }));
    fireEvent.press(await screen.findByRole("button", { name: "Revocar acceso" }));
    fireEvent.press(screen.getByRole("button", { name: "Confirmar revocación" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No puedes revocar tu propia cuenta.",
    );
    expect(screen.queryByText("La cuenta quedó revocada.")).not.toBeOnTheScreen();
    expect(screen.getByLabelText("Estado: Habilitada")).toBeOnTheScreen();
  });

  test("un rechazo del servidor se muestra como acceso denegado y no deja datos de cuentas", async () => {
    const readAccounts = jest
      .spyOn(mobileDependencies.administratorAccountsPort, "readStaffAccounts")
      .mockRejectedValue({ data: { code: "unauthorized", message: "No autorizado" } });
    try {
      renderRouter(appDirectory);
      fireEvent.press(await screen.findByRole("button", { name: "Entrar como Administrador" }));
      fireEvent.press(await screen.findByRole("button", { name: "Abrir cuentas de personal" }));

      expect(await screen.findByRole("header", { name: "Acceso denegado" })).toBeOnTheScreen();
      expect(screen.queryByText("Alex Rojas")).not.toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeOnTheScreen();
    } finally {
      readAccounts.mockRestore();
    }
  });

  test("otro rol no consulta cuentas al intentar abrir la administración", async () => {
    const readAccounts = jest.spyOn(
      mobileDependencies.administratorAccountsPort,
      "readStaffAccounts",
    );
    try {
      const navigation = renderRouter(appDirectory);
      fireEvent.press(await screen.findByRole("button", { name: "Entrar como Estudiante" }));
      await screen.findByText("Inicio de Estudiante");
      readAccounts.mockClear();

      await routerAct(async () => {
        router.push("/administrador/usuarios");
        await Promise.resolve();
      });

      await routerWaitFor(() => expect(navigation.getPathname()).toBe("/estudiante"));
      expect(screen.getByText("Acceso denegado")).toBeOnTheScreen();
      expect(readAccounts).not.toHaveBeenCalled();
    } finally {
      readAccounts.mockRestore();
    }
  });
});

describe("acciones sobre una cuenta", () => {
  test("una segunda pulsación mientras la primera sigue en curso no repite la habilitación", async () => {
    const adapter = createDemoAdministratorAccountsAdapter();
    let finish!: () => void;
    const enableStaffAccount = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const port: AdministratorAccountsPort = { ...adapter, enableStaffAccount };
    const { result } = renderHook(() =>
      useAdministratorAccount(port, "staff-account-professional-1", jest.fn()),
    );
    await waitFor(() => expect(result.current.status).toBe("success"));

    let first!: Promise<void>;
    act(() => {
      first = result.current.enable();
      void result.current.enable();
    });
    expect(enableStaffAccount).toHaveBeenCalledTimes(1);

    await act(async () => {
      finish();
      await first;
    });
    expect(result.current.action.status).toBe("success");
  });

  test("un rechazo de permiso al actuar se distingue de un fallo y no cambia nada", async () => {
    const adapter = createDemoAdministratorAccountsAdapter();
    const onChanged = jest.fn();
    const port: AdministratorAccountsPort = {
      ...adapter,
      enableStaffAccount: jest.fn().mockRejectedValue({ data: { code: "unauthorized" } }),
    };
    const { result } = renderHook(() =>
      useAdministratorAccount(port, "staff-account-professional-1", onChanged),
    );
    await waitFor(() => expect(result.current.status).toBe("success"));

    await act(async () => {
      await result.current.enable();
    });

    expect(result.current.action).toEqual({ status: "denied" });
    expect(onChanged).not.toHaveBeenCalled();
  });

  test("un error inesperado se oculta tras un mensaje propio y el reintento funciona", async () => {
    const adapter = createDemoAdministratorAccountsAdapter();
    const onChanged = jest.fn();
    const enableStaffAccount = jest
      .fn()
      .mockRejectedValueOnce(new Error("SDK privado"))
      .mockImplementation(adapter.enableStaffAccount);
    const port: AdministratorAccountsPort = { ...adapter, enableStaffAccount };
    const { result } = renderHook(() =>
      useAdministratorAccount(port, "staff-account-professional-1", onChanged),
    );
    await waitFor(() => expect(result.current.status).toBe("success"));

    await act(async () => {
      await result.current.enable();
    });
    expect(result.current.action).toEqual({
      status: "error",
      error: new Error("No pudimos habilitar la cuenta. Intenta nuevamente."),
    });
    expect(onChanged).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.enable();
    });
    expect(result.current.action.status).toBe("success");
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
});
