import {
  RoleTabBar,
  RoleTabIcon,
  roleTabAccessibilityLabel,
  Tabs,
  useRoleTabScreenOptions,
} from "./role-tabs";

// Pestañas del Profesional; `inicio` y el detalle de una solicitud existen como rutas, pero no como pestañas.
export default function ProfessionalLayout() {
  const screenOptions = useRoleTabScreenOptions();

  return (
    <Tabs
      tabBar={(props) => <RoleTabBar {...props} />}
      initialRouteName="(agenda)"
      screenOptions={screenOptions}
    >
      <Tabs.Screen name="inicio" options={{ href: null }} />
      <Tabs.Screen
        name="(agenda)"
        options={{
          title: "Agenda",
          tabBarAccessibilityLabel: roleTabAccessibilityLabel("Agenda", 1, 4),
          tabBarIcon: ({ color }) => <RoleTabIcon color={String(color)} name="calendar" />,
        }}
      />
      <Tabs.Screen
        name="estudiantes"
        options={{
          title: "Solicitudes",
          tabBarAccessibilityLabel: roleTabAccessibilityLabel("Solicitudes", 2, 4),
          tabBarIcon: ({ color }) => <RoleTabIcon color={String(color)} name="clipboardList" />,
        }}
      />
      <Tabs.Screen name="estudiantes/[requestId]" options={{ href: null }} />
      <Tabs.Screen
        name="acompanamientos"
        options={{
          title: "Acompañamientos",
          tabBarAccessibilityLabel: roleTabAccessibilityLabel("Acompañamientos", 3, 4),
          tabBarIcon: ({ color }) => <RoleTabIcon color={String(color)} name="users" />,
        }}
      />
      <Tabs.Screen
        name="perfil"
        options={{
          title: "Perfil",
          tabBarAccessibilityLabel: roleTabAccessibilityLabel("Perfil", 4, 4),
          tabBarIcon: ({ color }) => <RoleTabIcon color={String(color)} name="user" />,
        }}
      />
    </Tabs>
  );
}
