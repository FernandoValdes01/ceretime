import { Redirect } from "expo-router";

import { mobileDependencies } from "../../src/composition/mobile-dependencies";
import { useNavigationSession } from "../../src/presentation/navigation/session";
import { NotificationsScreen } from "../../src/presentation/avisos/notifications-screen";

export default function NotificationsRoute() {
  const { session } = useNavigationSession();
  const role = session?.user.role;
  if (!role || role === "administrador") return <Redirect href="/" />;

  return (
    <NotificationsScreen
      key={session.user.id}
      role={role}
      port={mobileDependencies.notificationsPort}
    />
  );
}
