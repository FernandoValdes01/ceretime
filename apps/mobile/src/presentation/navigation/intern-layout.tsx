import { Tabs, useRoleTabScreenOptions } from "./role-tabs";

// El Practicante tiene un solo destino principal, sus asignaciones.
export default function InternLayout() {
  const screenOptions = useRoleTabScreenOptions();

  return (
    <Tabs tabBar={() => null} screenOptions={screenOptions}>
      <Tabs.Screen name="asignaciones" />
      <Tabs.Screen name="index" options={{ href: null }} />
      <Tabs.Screen name="sin-asignacion" options={{ href: null }} />
    </Tabs>
  );
}
