import { useEffect, useRef } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { institutionalLogins } from "../../domain/auth-models";
import { useAccessibilityColors } from "../accessibility/accessibility-preferences-provider";
import { Action, Screen } from "../components/screen";
import { StudentText } from "../estudiante/student-text";
import { useNavigationSession } from "../navigation/session";

export function LoginScreen() {
  const { signInInstitutional, status, error } = useNavigationSession();
  const loadingMessage = "Verificando tu cuenta…";
  const isLoading = status === "loading";
  const colors = useAccessibilityColors();
  const errorRef = useRef<View>(null);

  useEffect(() => {
    if (isLoading) {
      AccessibilityInfo.announceForAccessibility(loadingMessage);
    } else if (status === "error" && error && errorRef.current) {
      AccessibilityInfo.sendAccessibilityEvent(errorRef.current, "focus");
    }
  }, [error, isLoading, loadingMessage, status]);

  return (
    <Screen
      title="Ingresa a CERETI"
      description="Usa tu cuenta institucional de Google. Tu rol lo define CERETI al validar tu cuenta."
    >
      <View style={styles.selector}>
        {institutionalLogins.map(({ population, emailSuffix }) => (
          <Action
            key={population}
            disabled={isLoading}
            label={`Continuar con cuenta ${emailSuffix}`}
            onPress={() => void signInInstitutional(population)}
          />
        ))}
        {isLoading ? (
          <StudentText
            accessibilityRole="progressbar"
            style={[styles.status, { color: colors.primary }]}
          >
            {loadingMessage}
          </StudentText>
        ) : null}
        {error ? (
          <View
            ref={errorRef}
            accessible
            accessibilityLabel={error}
            accessibilityRole="alert"
            style={styles.errorContainer}
          >
            <StudentText accessible={false} style={[styles.error, { color: colors.error }]}>
              {error}
            </StudentText>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  selector: { gap: 14 },
  status: { color: "#246259", fontSize: 16, textAlign: "center" },
  errorContainer: { alignSelf: "stretch" },
  error: {
    color: "#8A1C13",
    fontSize: 16,
    lineHeight: 23,
    textAlign: "center",
  },
});
