import { Stack } from "expo-router";

import { appHeaderOptions } from "../../src/presentation/navigation/app-header-options";

export default function ProtectedLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="estudiante" />
      <Stack.Screen name="profesional" />
      <Stack.Screen name="practicante" />
      <Stack.Screen name="administrador" />
      <Stack.Screen name="preferencias" />
      <Stack.Screen name="avisos" options={{ ...appHeaderOptions, headerBackVisible: true }} />
    </Stack>
  );
}
