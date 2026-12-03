import { Stack } from "expo-router";
import { useMemo } from "react";

import { mobileDependencies } from "../../../../src/composition/mobile-dependencies";
import {
  StudentAreaProvider,
  useStudentAreaContext,
} from "../../../../src/presentation/estudiante/student-area-provider";
import { RoleGuard } from "../../../../src/presentation/navigation/role-guard";
import { useNavigationSession } from "../../../../src/presentation/navigation/session";

// El profesional cambia las solicitudes fuera de la app: cada pantalla que recupera el foco vuelve a leer.
function StudentRequestsStack() {
  const { refresh } = useStudentAreaContext();
  return (
    <Stack screenOptions={{ headerShown: false }} screenListeners={{ focus: refresh }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[requestId]" options={{ headerShown: false }} />
      <Stack.Screen name="[requestId]/acompanamiento" options={{ headerShown: false }} />
    </Stack>
  );
}

export default function StudentRequestsLayout() {
  const { session } = useNavigationSession();
  const user = session?.user;
  const reader = useMemo(
    () =>
      user
        ? mobileDependencies.createStudentAreaReader(user)
        : mobileDependencies.studentAreaReader,
    [user],
  );

  return (
    <RoleGuard requiredRole="estudiante">
      <StudentAreaProvider
        reader={reader}
        actions={mobileDependencies.studentRequestSubmitter.requestActions}
      >
        <StudentRequestsStack />
      </StudentAreaProvider>
    </RoleGuard>
  );
}
