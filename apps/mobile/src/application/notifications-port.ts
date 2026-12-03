import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../../convex/_generated/api";
import type { NotificationReadStatus } from "../../../../convex/domain/notifications/notification";

export type { NotificationReadStatus };

export type OwnNotification = FunctionReturnType<
  typeof api.presentation.notifications.openNotification
>;

export interface NotificationsPort {
  list(
    filter: NotificationReadStatus | undefined,
    cursor: string | null,
  ): Promise<{ page: OwnNotification[]; continueCursor: string; isDone: boolean }>;
  open(id: OwnNotification["id"]): Promise<OwnNotification>;
  markRead(id: OwnNotification["id"]): Promise<void>;
}
