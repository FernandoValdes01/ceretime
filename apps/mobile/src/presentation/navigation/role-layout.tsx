import {
  RoleTabBar,
  RoleTabIcon,
  roleTabAccessibilityLabel,
  Tabs,
  useRoleTabScreenOptions,
} from "./role-tabs";

// Pestañas del Administrador: inicio y usuarios.
export default function RoleLayout() {
  const screenOptions = useRoleTabScreenOptions();

  return (
    <Tabs tabBar={(props) => <RoleTabBar {...props} />} screenOptions={screenOptions}>
      <Tabs.Screen
        name="index"
        options={{
          title: "Inicio",
          tabBarAccessibilityLabel: roleTabAccessibilityLabel("Inicio", 1, 2),
          tabBarIcon: ({ color }) => <RoleTabIcon color={String(color)} name="house" />,
        }}
      />
      <Tabs.Screen
        name="usuarios"
        options={{
          title: "Usuarios",
          tabBarAccessibilityLabel: roleTabAccessibilityLabel("Usuarios", 2, 2),
          tabBarIcon: ({ color }) => <RoleTabIcon color={String(color)} name="users" />,
        }}
      />
    </Tabs>
  );
}
