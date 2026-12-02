import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import type { AuthSession, InstitutionalPopulation } from "../src/domain/auth-models";
import { createAuthStub, studentSession } from "./fixtures/auth";
import { LoginScreen } from "../src/presentation/auth/login-screen";
import {
  NavigationSessionProvider,
  useNavigationSession,
} from "../src/presentation/navigation/session";

function ReadyLogin() {
  const { isRestoring } = useNavigationSession();
  return isRestoring ? null : <LoginScreen />;
}

test("anuncia la carga una vez, enfoca el error y permite reintentar", async () => {
  const announce = jest
    .spyOn(AccessibilityInfo, "announceForAccessibility")
    .mockImplementation(() => undefined);
  const sendAccessibilityEvent = jest
    .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
    .mockImplementation(() => undefined);
  let rejectInitial!: (error: Error) => void;
  const initial = new Promise<AuthSession>((_resolve, reject) => {
    rejectInitial = reject;
  });
  let resolveRetry!: (session: AuthSession) => void;
  const retry = new Promise<AuthSession>((resolve) => {
    resolveRetry = resolve;
  });
  const signInInstitutional = jest
    .fn<Promise<AuthSession>, [InstitutionalPopulation]>()
    .mockReturnValueOnce(initial)
    .mockReturnValueOnce(retry);
  const authPort = createAuthStub({ signInInstitutional });

  render(
    <NavigationSessionProvider authPort={authPort}>
      <ReadyLogin />
    </NavigationSessionProvider>,
  );

  const loginButton = await screen.findByRole("button", {
    name: "Continuar con cuenta @alu.uct.cl",
  });
  await act(async () => fireEvent.press(loginButton));

  expect(screen.getByRole("progressbar")).toBeOnTheScreen();
  expect(announce).toHaveBeenCalledTimes(1);
  expect(announce).toHaveBeenCalledWith("Verificando tu cuenta…");

  await act(async () => {
    rejectInitial(new Error("No fue posible iniciar sesión."));
    await Promise.resolve();
  });

  expect(
    await screen.findByRole("alert", { name: "No fue posible iniciar sesión." }),
  ).toBeOnTheScreen();
  expect(announce).toHaveBeenCalledTimes(1);
  expect(sendAccessibilityEvent).toHaveBeenCalledTimes(1);
  expect(sendAccessibilityEvent).toHaveBeenCalledWith(expect.anything(), "focus");
  expect(screen.getByRole("button", { name: "Continuar con cuenta @alu.uct.cl" })).toBeEnabled();

  await act(async () => {
    fireEvent.press(screen.getByRole("button", { name: "Continuar con cuenta @alu.uct.cl" }));
    await Promise.resolve();
  });

  expect(announce).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("progressbar")).toBeOnTheScreen();
  expect(sendAccessibilityEvent).toHaveBeenCalledTimes(1);

  await act(async () => {
    resolveRetry(studentSession);
    await retry;
  });

  expect(signInInstitutional).toHaveBeenCalledTimes(2);
  expect(sendAccessibilityEvent).toHaveBeenCalledTimes(1);
  announce.mockRestore();
  sendAccessibilityEvent.mockRestore();
});
