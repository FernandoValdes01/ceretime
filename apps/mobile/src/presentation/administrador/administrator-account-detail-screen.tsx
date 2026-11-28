import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { isMobileAccessDenied } from "@/application/access-denied";
import type { StaffAccount, StaffAccountEnablement } from "@/domain/administrator-account-models";
import { AppHeader } from "@/presentation/components/app-header";
import { StudentFonts, StudentText } from "@/presentation/estudiante/student-text";
import { formatRequestDate } from "@/presentation/estudiante/student-request-formatters";
import {
  useAdministratorAccount,
  type AccountActionState,
} from "@/presentation/hooks/use-administrator-accounts";
import { RoleGuard } from "@/presentation/navigation/role-guard";
import { toMobileOperationError } from "@/presentation/to-mobile-operation-error";
import { AccountStatusBadge } from "./administrator-account-status-badge";
import { useAdministratorAccountsContext } from "./administrator-accounts-provider";

// Mismo tope que el servidor (`account_fields_invalid` con más de 500 caracteres).
const REVOCATION_REASON_MAX_LENGTH = 500;

const accessDeniedMessage = "Acceso denegado. Tu cuenta no tiene permiso para esta acción.";

const formatDate = (instant: number) => formatRequestDate(new Date(instant).toISOString());

function historyLines(event: StaffAccountEnablement): string[] {
  const lines = [
    `Habilitada el ${formatDate(event.enabledAt)}${event.enabledByName ? ` por ${event.enabledByName}` : ""}`,
  ];
  if (event.revokedAt !== undefined) {
    lines.push(
      `Revocada el ${formatDate(event.revokedAt)}${event.revokedByName ? ` por ${event.revokedByName}` : ""}`,
    );
    if (event.revocationReason) lines.push(`Motivo: ${event.revocationReason}`);
  }
  return lines;
}

function ActionFeedback({ action }: { readonly action: AccountActionState }) {
  if (action.status === "success") {
    return (
      <View accessible accessibilityLiveRegion="polite" style={styles.successMessage}>
        <StudentText style={styles.successText}>{action.message}</StudentText>
      </View>
    );
  }
  if (action.status === "error") {
    return (
      <View
        accessible
        accessibilityLiveRegion="assertive"
        accessibilityRole="alert"
        style={styles.errorMessage}
      >
        <StudentText style={styles.errorText}>{action.error.message}</StudentText>
      </View>
    );
  }
  if (action.status === "denied") {
    return (
      <View
        accessible
        accessibilityLiveRegion="assertive"
        accessibilityRole="alert"
        style={styles.errorMessage}
      >
        <StudentText style={styles.errorText}>{accessDeniedMessage}</StudentText>
      </View>
    );
  }
  return null;
}

function Button({
  label,
  hint,
  onPress,
  disabled,
  loading,
  tone = "primary",
}: {
  readonly label: string;
  readonly hint?: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly tone?: "primary" | "danger" | "quiet";
}) {
  return (
    <Pressable
      cssInterop={false}
      accessibilityHint={hint}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles[tone],
        pressed && styles.pressed,
        (disabled || loading) && styles.disabled,
      ]}
    >
      {loading ? <ActivityIndicator accessible={false} color="#FFFFFF" /> : null}
      <StudentText
        weight="semibold"
        style={[styles.buttonText, tone === "quiet" && styles.quietText]}
      >
        {label}
      </StudentText>
    </Pressable>
  );
}

function AccountActions({
  account,
  action,
  onEnable,
  onRevoke,
}: {
  readonly account: StaffAccount;
  readonly action: AccountActionState;
  readonly onEnable: () => void;
  readonly onRevoke: (reason: string) => void;
}) {
  const [revoking, setRevoking] = useState(false);
  const [reason, setReason] = useState("");
  const busy = action.status === "loading";

  if (account.status !== "enabled") {
    return (
      <Button
        label={
          busy
            ? "Habilitando…"
            : account.status === "revoked"
              ? "Habilitar de nuevo"
              : "Habilitar cuenta"
        }
        hint="Permite entrar al área de gestión, sin asignar acompañamientos"
        loading={busy}
        onPress={onEnable}
      />
    );
  }
  if (!revoking) {
    return (
      <Button
        label="Revocar acceso"
        hint="Pide un motivo opcional antes de confirmar"
        tone="danger"
        onPress={() => setRevoking(true)}
      />
    );
  }
  return (
    <View style={styles.revocationForm}>
      <StudentText weight="semibold" style={styles.fieldLabel}>
        Motivo (opcional)
      </StudentText>
      <TextInput
        accessibilityLabel="Motivo de la revocación"
        editable={!busy}
        maxLength={REVOCATION_REASON_MAX_LENGTH}
        multiline
        onChangeText={setReason}
        placeholder="Por ejemplo: término del convenio"
        placeholderTextColor="#687A7D"
        style={styles.reasonInput}
        value={reason}
      />
      <Button
        label={busy ? "Revocando…" : "Confirmar revocación"}
        hint="La cuenta pierde el acceso en su siguiente petición"
        tone="danger"
        loading={busy}
        onPress={() => onRevoke(reason)}
      />
      <Button label="Cancelar" disabled={busy} tone="quiet" onPress={() => setRevoking(false)} />
    </View>
  );
}

export function AdministratorAccountDetailScreen() {
  const { accountId } = useLocalSearchParams<{ accountId: string }>();
  const { port, list } = useAdministratorAccountsContext();
  const { status, data, error, reload, action, enable, revoke } = useAdministratorAccount(
    port,
    typeof accountId === "string" ? accountId : "",
    list.reload,
  );

  return (
    <RoleGuard requiredRole="administrador">
      <StudentFonts>
        <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
          <AppHeader onBack={() => router.back()} />
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <ActionFeedback action={action} />

            {status === "loading" ? (
              <View style={styles.stateCard}>
                <ActivityIndicator accessible={false} color="#087D70" />
                <StudentText weight="semibold" style={styles.stateTitle}>
                  Cargando cuenta…
                </StudentText>
              </View>
            ) : null}
            {status === "error" && isMobileAccessDenied(error) ? (
              <View style={styles.stateCard}>
                <StudentText accessibilityRole="header" weight="semibold" style={styles.stateTitle}>
                  Acceso denegado
                </StudentText>
                <StudentText style={styles.stateMessage}>
                  Tu cuenta no tiene permiso para ver esta cuenta.
                </StudentText>
              </View>
            ) : null}
            {status === "error" && !isMobileAccessDenied(error) ? (
              <View style={styles.stateCard}>
                <StudentText accessibilityRole="header" weight="semibold" style={styles.stateTitle}>
                  No pudimos cargar la cuenta
                </StudentText>
                <StudentText style={styles.stateMessage}>
                  {toMobileOperationError(error, "Intenta nuevamente.").message}
                </StudentText>
                <Button label="Reintentar" onPress={reload} />
              </View>
            ) : null}
            {status === "success" ? (
              <>
                <View style={styles.identity}>
                  <StudentText accessibilityRole="header" weight="bold" style={styles.title}>
                    {data.account.displayName}
                  </StudentText>
                  <StudentText style={styles.email}>{data.account.email}</StudentText>
                  <AccountStatusBadge status={data.account.status} />
                </View>

                <AccountActions
                  key={data.account.status}
                  account={data.account}
                  action={action}
                  onEnable={() => void enable()}
                  onRevoke={(reason) => void revoke(reason)}
                />

                <View style={styles.history}>
                  <StudentText
                    accessibilityRole="header"
                    weight="semibold"
                    style={styles.sectionTitle}
                  >
                    Historial
                  </StudentText>
                  {data.history.length === 0 ? (
                    <StudentText style={styles.stateMessage}>
                      Esta cuenta aún no tiene habilitaciones registradas.
                    </StudentText>
                  ) : (
                    data.history.map((event) => (
                      <View key={event.id} accessible style={styles.event}>
                        {historyLines(event).map((line) => (
                          <StudentText key={line} style={styles.eventLine}>
                            {line}
                          </StudentText>
                        ))}
                      </View>
                    ))
                  )}
                </View>
              </>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </StudentFonts>
    </RoleGuard>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F7FAF9" },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 96, gap: 20 },
  identity: { gap: 8 },
  title: { color: "#182C31", fontSize: 28, lineHeight: 34 },
  email: { color: "#42565B", fontSize: 16, lineHeight: 24 },
  history: { gap: 12 },
  sectionTitle: { color: "#182C31", fontSize: 18, lineHeight: 24 },
  event: { gap: 2 },
  eventLine: { color: "#42565B", fontSize: 15, lineHeight: 22 },
  revocationForm: { gap: 12 },
  fieldLabel: { color: "#182C31", fontSize: 15, lineHeight: 20 },
  reasonInput: {
    minHeight: 88,
    padding: 12,
    borderWidth: 1,
    borderColor: "#C9D9D6",
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    color: "#182C31",
    fontSize: 16,
    lineHeight: 22,
    textAlignVertical: "top",
  },
  button: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
  },
  primary: { backgroundColor: "#087D70" },
  danger: { backgroundColor: "#8A2B1F" },
  quiet: { backgroundColor: "transparent" },
  buttonText: { color: "#FFFFFF", fontSize: 16, lineHeight: 21 },
  quietText: { color: "#42565B" },
  pressed: { opacity: 0.78 },
  disabled: { opacity: 0.62 },
  successMessage: { padding: 12, borderRadius: 10, backgroundColor: "#E8F4F1" },
  successText: { color: "#087D70", fontSize: 14, lineHeight: 20 },
  errorMessage: { padding: 12, borderRadius: 10, backgroundColor: "#FFF3D8" },
  errorText: { color: "#704336", fontSize: 14, lineHeight: 20 },
  stateCard: {
    alignItems: "flex-start",
    gap: 10,
    padding: 18,
    borderWidth: 1,
    borderColor: "#C9D9D6",
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
  },
  stateTitle: { color: "#182C31", fontSize: 18, lineHeight: 24 },
  stateMessage: { color: "#42565B", fontSize: 15, lineHeight: 22 },
});
