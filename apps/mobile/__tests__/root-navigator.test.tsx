import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo, Button } from "react-native";

import type { InstitutionalAuthPort } from "../src/application/auth-port";
import type { AuthSession, DemoAccessAccount } from "../src/domain/auth-models";
import { demoAuthCredentials } from "../src/infrastructure/demo-auth-adapter";
import { RootNavigator } from "../src/presentation/navigation/root-navigator";
import {
  NavigationSessionProvider,
  useNavigationSession,
} from "../src/presentation/navigation/session";

jest.mock("expo-router", () => {
  const { Text } = jest.requireActual("react-native");
  const Stack = () => <Text>Navegación lista</Text>;
  Stack.Screen = () => null;
  Stack.Protected = () => null;
  return { Stack };
});

function renderNavigator(
  restoreSession: InstitutionalAuthPort["restoreSession"],
  demoAccounts: readonly DemoAccessAccount[] = [],
  signInInstitutional: InstitutionalAuthPort["signInInstitutional"] = jest.fn(async () => null),
) {
  const port: InstitutionalAuthPort = {
    restoreSession,
    signInInstitutional,
    logout: jest.fn(async () => undefined),
    readDemoAccess: jest.fn(async () => demoAccounts),
    signInDemo: jest.fn(async () => null),
  };
  return render(
    <NavigationSessionProvider authPort={port} demoCredentials={demoAuthCredentials}>
      <SignInButton />
      <RootNavigator />
    </NavigationSessionProvider>,
  );
}

function SignInButton() {
  const { isRestoring, session, signInInstitutional } = useNavigationSession();
  if (isRestoring || session) return null;
  return <Button title="Iniciar sesión" onPress={() => void signInInstitutional("estudiante")} />;
}

test("mientras se recupera la sesión anuncia la carga una sola vez y luego muestra la navegación", async () => {
  const announce = jest
    .spyOn(AccessibilityInfo, "announceForAccessibility")
    .mockImplementation(() => undefined);
  let finishRestoring!: () => void;
  const restoring = new Promise<null>((resolve) => {
    finishRestoring = () => resolve(null);
  });

  renderNavigator(() => restoring);

  expect(screen.getByText("Cargando CERETI…")).toBeTruthy();
  expect(screen.getByText("Recuperando tu sesión.")).toBeTruthy();
  expect(announce).toHaveBeenCalledTimes(1);
  expect(announce).toHaveBeenCalledWith("Cargando CERETI… Recuperando tu sesión.");

  finishRestoring();

  await waitFor(() => expect(screen.getByText("Navegación lista")).toBeTruthy());
  expect(screen.queryByText("Cargando CERETI…")).toBeNull();
  expect(announce).toHaveBeenCalledTimes(1);
});

test("quien hará la demostración elige un rol de prueba o sigue con su cuenta", async () => {
  const ownSession: AuthSession = {
    user: {
      id: "operador@alu.uct.cl",
      displayName: "Operador",
      email: "operador@alu.uct.cl",
      role: "estudiante",
      assignedAccompaniments: [],
    },
  };
  renderNavigator(
    async () => null,
    [
      { role: "estudiante", email: "demo.estudiante@alu.uct.cl" },
      { role: "administrador", email: "demo.administrador@uct.cl" },
    ],
    async () => ownSession,
  );

  fireEvent.press(await screen.findByRole("button", { name: "Iniciar sesión" }));

  expect(await screen.findByText("Acceso de prueba")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Entrar como Estudiante" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Entrar como Administrador" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Entrar como Profesional" })).toBeNull();

  fireEvent.press(screen.getByRole("button", { name: "Seguir con mi cuenta" }));

  expect(screen.getByText("Navegación lista")).toBeTruthy();
});
