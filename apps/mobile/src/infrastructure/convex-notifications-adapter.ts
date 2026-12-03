import { api } from "../../../../convex/_generated/api";
import type { NotificationsPort } from "../application/notifications-port";
import type { MobileConvexClient } from "./convex-client";

export function createConvexNotificationsAdapter(client: MobileConvexClient): NotificationsPort {
  const notifications = api.presentation.notifications;
  return {
    list: (readStatus, cursor) =>
      client.query(notifications.listOwnNotifications, {
        ...(readStatus === undefined ? {} : { readStatus }),
        paginationOpts: { cursor, numItems: 20 },
      }),
    open: (notificationId) => client.query(notifications.openNotification, { notificationId }),
    async markRead(notificationId) {
      await client.mutation(notifications.markNotificationRead, { notificationId });
    },
  };
}
