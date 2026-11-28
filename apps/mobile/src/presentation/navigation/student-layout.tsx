import { router, type NativeStackNavigationOptions } from "expo-router";
import { StyleSheet, View } from "react-native";

import { mobileDependencies } from "../../composition/mobile-dependencies";
import { useAccessibilityColors } from "../accessibility/accessibility-preferences-provider";
import { SpeechCommandLauncher } from "../accessibility/speech-controls";
import { appHeaderOptions } from "./app-header-options";
import {
  RoleTabBar,
  RoleTabIcon,
  roleTabAccessibilityLabel,
  Tabs,
  useRoleTabScreenOptions,
} from "./role-tabs";

export const studentLayoutScreenOptions = appHeaderOptions;

export const studentRequestScreenOptions = {
  ...appHeaderOptions,
  headerBackVisible: true,
} satisfies NativeStackNavigationOptions;

// Pestañas del Estudiante con los comandos de voz fijos sobre la barra.
export default function StudentLayout() {
  const screenOptions = useRoleTabScreenOptions();
  const colors = useAccessibilityColors();
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        tabBar={(props) => (
          <View>
            <View style={[styles.commands, { backgroundColor: colors.background }]}>
              <SpeechCommandLauncher
                speechPort={mobileDependencies.speechRecognitionPort}
                onOpenRequests={() => router.push("/estudiante/solicitudes")}
                onBack={() => (router.canGoBack() ? router.back() : router.replace("/estudiante"))}
                inline
              />
            </View>
            <RoleTabBar {...props} />
          </View>
        )}
        screenOptions={screenOptions}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: "Inicio",
            tabBarAccessibilityLabel: roleTabAccessibilityLabel("Inicio", 1, 4),
            tabBarIcon: ({ color }) => <RoleTabIcon color={String(color)} name="house" />,
          }}
        />
        <Tabs.Screen
          name="solicitudes"
          options={{
            title: "Solicitudes",
            tabBarAccessibilityLabel: roleTabAccessibilityLabel("Solicitudes", 2, 4),
            tabBarIcon: ({ color }) => <RoleTabIcon color={String(color)} name="clipboardList" />,
          }}
        />
        <Tabs.Screen
          name="horarios"
          options={{
            title: "Horarios",
            tabBarAccessibilityLabel: roleTabAccessibilityLabel("Horarios", 3, 4),
            tabBarIcon: ({ color }) => <RoleTabIcon color={String(color)} name="calendar" />,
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
        <Tabs.Screen name="nueva-solicitud" options={{ href: null }} />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  commands: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
});
