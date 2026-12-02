import { useEffect, useRef } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { useAccessibilityColors } from "../accessibility/accessibility-preferences-provider";
import { Action, Screen } from "../components/screen";
import { StudentText } from "../estudiante/student-text";
import { roles } from "../navigation/roles";
import { useNavigationSession } from "../navigation/session";

const loadingMessage = "Entrando con la cuenta de prueba…";

/**
 * Elección de rol del acceso de prueba, igual que en Web. El servidor la ofrece tras el ingreso
 * institucional solo a quien hará la demostración (`DEMO_LOGIN_ENABLED` y `DEMO_ALLOWED_EMAILS`).
 * Cada botón reemplaza la sesión por la cuenta ficticia de ese rol, con las mismas restricciones de
 * acceso; «Seguir con mi cuenta» va al portal habitual.
 */
export function DemoAccessScreen() {
  const { demoAccounts, signInDemo, continueWithOwnAccount, status, error } =
    useNavigationSession();
  const isLoading = status === "loading";
  const colors = useAccessibilityColors();
  const errorRef = useRef<View>(null);

  useEffect(() => {
    if (isLoading) {
      AccessibilityInfo.announceForAccessibility(loadingMessage);
    } else if (status === "error" && error && errorRef.current) {
      AccessibilityInfo.sendAccessibilityEvent(errorRef.current, "focus");
    }
  }, [error, isLoading, status]);

  return (
    <Screen
      title="Acceso de prueba"
      description="Elige un rol para entrar con su cuenta ficticia, o sigue con tu cuenta."
    >
      <View style={styles.selector}>
        {roles
          .filter(({ id }) => demoAccounts.some((account) => account.role === id))
          .map(({ id, label }) => (
            <Action
              key={id}
              disabled={isLoading}
              label={`Entrar como ${label}`}
              onPress={() => void signInDemo(id)}
            />
          ))}
        <Action
          disabled={isLoading}
          label="Seguir con mi cuenta"
          onPress={continueWithOwnAccount}
        />
        {isLoading ? (
          <StudentText
            accessibilityRole="progressbar"
            style={[styles.status, { color: colors.primary }]}
          >
            {loadingMessage}
          </StudentText>
        ) : null}
        {error ? (
          <View ref={errorRef} accessible accessibilityLabel={error} accessibilityRole="alert">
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
  status: { fontSize: 16, textAlign: "center" },
  error: { fontSize: 16, lineHeight: 23, textAlign: "center" },
});
