import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";

import type { NotificationsPort, OwnNotification } from "../../application/notifications-port";
import { NotificationsScreen } from "./notifications-screen";

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useNavigation: () => ({ isFocused: () => true }),
}));

const notice: OwnNotification = {
  id: "notice" as OwnNotification["id"],
  recipientId: "student" as OwnNotification["recipientId"],
  requestId: "request" as Extract<OwnNotification, { requestId: string }>["requestId"],
  kind: "request_information_requested",
  occurredAt: Date.UTC(2026, 0, 1, 15, 0),
  readStatus: "pending",
  version: "v1",
};

function renderInbox() {
  const port = {
    list: jest.fn(async () => ({ page: [notice], continueCursor: "", isDone: true })),
    open: jest.fn(async () => notice),
    markRead: jest.fn(async () => {}),
  } satisfies NotificationsPort;
  render(<NotificationsScreen role="estudiante" port={port} />);
  return port;
}

test("abre la solicitud de un aviso propio y lo marca como leído", async () => {
  const port = renderInbox();
  fireEvent.press(await screen.findByRole("button", { name: "Ver detalle" }));

  await waitFor(() => {
    expect(port.open).toHaveBeenCalledWith(notice.id);
    expect(port.markRead).toHaveBeenCalledWith(notice.id);
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/estudiante/solicitudes/[requestId]",
      params: { requestId: "request" },
    });
  });
  expect(screen.queryByRole("button", { name: "Marcar como leído" })).toBeNull();
});

test("filtra pendientes y conserva el aviso tras perder acceso al detalle", async () => {
  jest.mocked(router.push).mockClear();
  const port = renderInbox();
  port.open.mockRejectedValueOnce({ data: { code: "unauthorized" } });
  fireEvent.press(screen.getByRole("button", { name: "Pendientes" }));
  fireEvent.press(await screen.findByRole("button", { name: "Ver detalle" }));

  expect(await screen.findByText(/Ya no tienes acceso/)).toBeOnTheScreen();
  expect(port.list).toHaveBeenLastCalledWith("pending", null);
  expect(port.markRead).not.toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();

  fireEvent.press(screen.getByRole("button", { name: "Marcar como leído" }));
  expect(await screen.findByText("No tienes avisos pendientes.")).toBeOnTheScreen();
});
