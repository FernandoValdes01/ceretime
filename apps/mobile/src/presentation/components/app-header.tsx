import { useState } from "react";

import { router } from "expo-router";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { getAccessibilityColorPalette } from "../accessibility/accessibility-color-palette";
import { StudentText } from "../estudiante/student-text";
import { useOptionalAccessibilityPreferences } from "../accessibility/accessibility-preferences-provider";
import { useOptionalNavigationSession } from "../navigation/session";
import { AppIcon } from "./app-icon";

export function AppHeader({
  onBack,
  showPreferencesAction = true,
  title = "CERETI",
}: {
  readonly onBack?: () => void;
  readonly showPreferencesAction?: boolean;
  readonly title?: string;
}) {
  const [focusedControl, setFocusedControl] = useState<string | null>(null);
  const navigationSession = useOptionalNavigationSession();
  const role = navigationSession?.role;
  const showNotices = role && role !== "administrador";
  const status = navigationSession?.status ?? "unauthenticated";
  const sessionError = navigationSession?.error;
  const isSigningOut = status === "loading";
  const accessibilityPreferences = useOptionalAccessibilityPreferences();
  const { width, fontScale } = useWindowDimensions();
  const textScale = accessibilityPreferences?.effective.textScale ?? fontScale;
  const iconScale = Math.min(1.5, Math.max(1, textScale));
  const expanded = textScale > 1.3 || width < 400;
  const isHighContrast = accessibilityPreferences?.effective.highContrast ?? false;
  const colors = getAccessibilityColorPalette(isHighContrast);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          expanded && styles.expandedHeader,
          { backgroundColor: colors.background },
        ]}
      >
        <View style={[styles.headerIdentity, expanded && styles.expandedIdentity]}>
          {onBack ? (
            <Pressable
              onFocus={() => setFocusedControl("Volver")}
              onBlur={() => setFocusedControl(null)}
              accessibilityLabel="Volver"
              accessibilityRole="button"
              onPress={onBack}
              style={[
                styles.backButton,
                focusedControl === "Volver" && [styles.focused, { outlineColor: colors.focus }],
              ]}
            >
              <AppIcon
                accessible={false}
                color={colors.secondary}
                name="chevronLeft"
                size={26 * iconScale}
                strokeWidth={2.2}
              />
            </Pressable>
          ) : null}
          <View style={styles.identity}>
            <StudentText
              numberOfLines={1}
              weight="bold"
              style={[styles.brand, { color: colors.primary }]}
            >
              {title}
            </StudentText>
          </View>
        </View>
        <View style={[styles.actions, expanded && styles.expandedActions]}>
          {showNotices ? (
            <Pressable
              onFocus={() => setFocusedControl("notices")}
              onBlur={() => setFocusedControl(null)}
              accessibilityLabel="Avisos"
              accessibilityRole="button"
              accessibilityState={{ disabled: isSigningOut }}
              disabled={isSigningOut}
              onPress={() => router.navigate("/avisos")}
              style={[
                styles.logoutButton,
                focusedControl === "notices" && [styles.focused, { outlineColor: colors.focus }],
              ]}
            >
              <AppIcon
                accessible={false}
                color={colors.primary}
                name="bell"
                size={22 * iconScale}
                strokeWidth={2.1}
              />
            </Pressable>
          ) : null}
          {showPreferencesAction ? (
            <Pressable
              onFocus={() => setFocusedControl("preferences")}
              onBlur={() => setFocusedControl(null)}
              accessibilityHint="Abre los ajustes compartidos de texto, contraste y movimiento"
              accessibilityLabel="Preferencias de accesibilidad"
              accessibilityRole="button"
              onPress={() => router.push("/preferencias")}
              style={[
                styles.logoutButton,
                focusedControl === "preferences" && [
                  styles.focused,
                  { outlineColor: colors.focus },
                ],
              ]}
            >
              <AppIcon
                accessible={false}
                color={colors.primary}
                name="settings"
                size={22 * iconScale}
                strokeWidth={2.1}
              />
            </Pressable>
          ) : null}
          <Pressable
            onFocus={() => setFocusedControl("logout")}
            onBlur={() => setFocusedControl(null)}
            accessibilityHint="Cierra tu sesión actual"
            accessibilityLabel={isSigningOut ? "Cerrando sesión…" : "Cerrar sesión"}
            accessibilityRole="button"
            accessibilityState={{ disabled: isSigningOut }}
            disabled={isSigningOut}
            onPress={() => void navigationSession?.signOut()}
            style={[
              styles.logoutButton,
              focusedControl === "logout" && [styles.focused, { outlineColor: colors.focus }],
            ]}
          >
            <AppIcon
              accessible={false}
              color={colors.secondary}
              name="logOut"
              size={21 * iconScale}
              strokeWidth={2.1}
            />
          </Pressable>
        </View>
      </View>
      {sessionError ? (
        <View
          accessibilityRole="alert"
          style={[styles.errorBanner, { backgroundColor: colors.errorSurface }]}
        >
          <AppIcon
            accessible={false}
            color={colors.error}
            name="alert"
            size={18}
            strokeWidth={2.2}
          />
          <StudentText style={[styles.errorText, { color: colors.error }]}>
            {sessionError}
          </StudentText>
          <Pressable
            onFocus={() => setFocusedControl("Cerrar aviso")}
            onBlur={() => setFocusedControl(null)}
            accessibilityLabel="Cerrar aviso"
            accessibilityRole="button"
            style={[
              styles.logoutButton,
              focusedControl === "Cerrar aviso" && [styles.focused, { outlineColor: colors.focus }],
            ]}
            onPress={navigationSession?.clearError}
          >
            <AppIcon accessible={false} color={colors.error} name="x" size={18} strokeWidth={2} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  focused: { outlineWidth: 3, outlineColor: "#2563EB", borderRadius: 8 },
  container: { backgroundColor: "#F7FAF9" },
  header: {
    minHeight: 68,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F7FAF9",
  },
  expandedHeader: { flexDirection: "column", alignItems: "stretch", paddingVertical: 8, gap: 4 },
  headerIdentity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" },
  expandedIdentity: { flex: 0, width: "100%" },
  expandedActions: { width: "100%", justifyContent: "flex-end" },
  identity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 9 },
  brand: { color: "#087D70", flexShrink: 1, fontSize: 19, letterSpacing: 1.4 },
  backButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 4,
  },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  logoutButton: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  errorBanner: {
    minHeight: 42,
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    backgroundColor: "#FFF3D8",
  },
  errorText: { flex: 1, color: "#704336", fontSize: 13, lineHeight: 18 },
});
