import { router } from "expo-router";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { isMobileAccessDenied } from "@/application/access-denied";
import {
  staffRoleLabels,
  type StaffAccount,
  type StaffRole,
} from "@/domain/administrator-account-models";
import { AppHeader } from "@/presentation/components/app-header";
import { AppIcon } from "@/presentation/components/app-icon";
import { StudentFonts, StudentText } from "@/presentation/estudiante/student-text";
import { RoleGuard } from "@/presentation/navigation/role-guard";
import { toMobileOperationError } from "@/presentation/to-mobile-operation-error";
import { AccountStatusBadge } from "./administrator-account-status-badge";
import { useAdministratorAccountsContext } from "./administrator-accounts-provider";

const roles: readonly StaffRole[] = ["professional", "admin"];

function RoleSwitch({
  role,
  onChange,
}: {
  readonly role: StaffRole;
  readonly onChange: (role: StaffRole) => void;
}) {
  return (
    <View style={styles.roleSwitch}>
      {roles.map((option) => (
        <Pressable
          key={option}
          cssInterop={false}
          accessibilityRole="button"
          accessibilityState={{ selected: option === role }}
          onPress={() => onChange(option)}
          style={[styles.roleOption, option === role && styles.roleOptionSelected]}
        >
          <StudentText
            weight="semibold"
            style={[styles.roleText, option === role && styles.roleTextSelected]}
          >
            {staffRoleLabels[option]}
          </StudentText>
        </Pressable>
      ))}
    </View>
  );
}

function AccountCard({ account }: { readonly account: StaffAccount }) {
  return (
    <Pressable
      cssInterop={false}
      accessibilityHint="Abre el detalle y el historial de la cuenta"
      accessibilityRole="button"
      onPress={() => router.push(`/administrador/usuarios/${account.id}`)}
      style={({ pressed }) => [styles.accountCard, pressed && styles.pressed]}
    >
      <View style={styles.accountIdentity}>
        <StudentText weight="semibold" style={styles.accountName}>
          {account.displayName}
        </StudentText>
        <StudentText style={styles.accountEmail}>{account.email}</StudentText>
        <AccountStatusBadge status={account.status} />
      </View>
      <AppIcon accessible={false} color="#687A7D" name="chevronRight" size={20} />
    </Pressable>
  );
}

export function AdministratorUsersScreen() {
  const { list } = useAdministratorAccountsContext();
  const { role, setRole, status, accounts, error, reload } = list;

  return (
    <RoleGuard requiredRole="administrador">
      <StudentFonts>
        <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
          <AppHeader />
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.introduction}>
              <StudentText accessibilityRole="header" weight="bold" style={styles.title}>
                Cuentas de personal
              </StudentText>
              <StudentText style={styles.description}>
                Habilitar o revocar una cuenta cambia su acceso, no sus acompañamientos.
              </StudentText>
            </View>

            <RoleSwitch role={role} onChange={setRole} />

            {status === "loading" ? (
              <View style={styles.stateCard}>
                <ActivityIndicator accessible={false} color="#087D70" />
                <StudentText weight="semibold" style={styles.stateTitle}>
                  Cargando cuentas…
                </StudentText>
              </View>
            ) : null}
            {status === "error" && isMobileAccessDenied(error) ? (
              <View style={styles.stateCard}>
                <StudentText accessibilityRole="header" weight="semibold" style={styles.stateTitle}>
                  Acceso denegado
                </StudentText>
                <StudentText style={styles.stateMessage}>
                  Tu cuenta no tiene permiso para administrar cuentas de personal.
                </StudentText>
              </View>
            ) : null}
            {status === "error" && !isMobileAccessDenied(error) ? (
              <View style={styles.stateCard}>
                <StudentText accessibilityRole="header" weight="semibold" style={styles.stateTitle}>
                  No pudimos cargar las cuentas
                </StudentText>
                <StudentText style={styles.stateMessage}>
                  {toMobileOperationError(error, "Intenta nuevamente.").message}
                </StudentText>
                <Pressable
                  cssInterop={false}
                  accessibilityRole="button"
                  onPress={reload}
                  style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
                >
                  <StudentText weight="semibold" style={styles.retryText}>
                    Reintentar
                  </StudentText>
                </Pressable>
              </View>
            ) : null}
            {status === "empty" ? (
              <View style={styles.stateCard}>
                <StudentText accessibilityRole="header" weight="semibold" style={styles.stateTitle}>
                  No hay cuentas de {staffRoleLabels[role].toLowerCase()}
                </StudentText>
                <StudentText style={styles.stateMessage}>
                  Las cuentas aparecen aquí cuando ingresan por primera vez.
                </StudentText>
              </View>
            ) : null}
            {status === "success" ? (
              <View style={styles.accountList}>
                {accounts.map((account) => (
                  <AccountCard key={account.id} account={account} />
                ))}
              </View>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </StudentFonts>
    </RoleGuard>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F7FAF9" },
  content: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 96 },
  introduction: { paddingTop: 20, paddingBottom: 18, paddingHorizontal: 4, gap: 8 },
  title: { color: "#182C31", fontSize: 30, lineHeight: 36 },
  description: { color: "#42565B", fontSize: 16, lineHeight: 24 },
  roleSwitch: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 14,
    backgroundColor: "#E8F4F1",
  },
  roleOption: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
  },
  roleOptionSelected: { backgroundColor: "#FFFFFF" },
  roleText: { color: "#42565B", fontSize: 15, lineHeight: 20 },
  roleTextSelected: { color: "#182C31" },
  accountList: { gap: 12, marginTop: 18 },
  accountCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#C9D9D6",
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    boxShadow: "0 2px 5px rgba(24, 44, 49, 0.08)",
  },
  accountIdentity: { flex: 1, gap: 6 },
  accountName: { color: "#182C31", fontSize: 17, lineHeight: 22 },
  accountEmail: { color: "#687A7D", fontSize: 13, lineHeight: 18 },
  pressed: { opacity: 0.78 },
  stateCard: {
    alignItems: "flex-start",
    gap: 10,
    marginTop: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: "#C9D9D6",
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
  },
  stateTitle: { color: "#182C31", fontSize: 18, lineHeight: 24 },
  stateMessage: { color: "#42565B", fontSize: 15, lineHeight: 22 },
  retryButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: 11,
    backgroundColor: "#087D70",
  },
  retryText: { color: "#FFFFFF", fontSize: 15, lineHeight: 20 },
});
