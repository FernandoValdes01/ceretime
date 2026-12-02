import { mobileDependencies } from "@/composition/mobile-dependencies";
import { ProfessionalAppointmentFollowUp } from "./professional-appointment-follow-up";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { StudentFonts, StudentText } from "@/presentation/estudiante/student-text";
import { useProfessionalAgendaContext } from "./professional-agenda-provider";
import { AppHeader } from "@/presentation/components/app-header";

export function ProfessionalAgendaDetailScreen() {
  const { appointmentId } = useLocalSearchParams<{ appointmentId: string }>();
  const { status, findAppointment, error, reload } = useProfessionalAgendaContext();
  const appointment = typeof appointmentId === "string" ? findAppointment(appointmentId) : null;

  return (
    <StudentFonts>
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <AppHeader onBack={() => router.back()} />
        <ScrollView contentContainerStyle={styles.content}>
          {status === "error" ? (
            <View style={styles.stateCard}>
              <StudentText accessibilityRole="header" weight="semibold" style={styles.stateTitle}>
                No pudimos cargar la actividad
              </StudentText>
              <StudentText style={styles.stateMessage}>
                {error instanceof Error ? error.message : "Intenta nuevamente."}
              </StudentText>
              <Pressable
                accessibilityLabel="Reintentar carga de actividad"
                accessibilityRole="button"
                onPress={reload}
                style={styles.retryButton}
              >
                <StudentText weight="semibold" style={styles.retryText}>
                  Reintentar
                </StudentText>
              </Pressable>
            </View>
          ) : appointment ? (
            <View style={styles.detailCard}>
              <StudentText weight="bold" style={styles.name}>
                {appointment.studentName}
              </StudentText>
              <StudentText accessibilityRole="header" weight="semibold" style={styles.title}>
                {appointment.title}
              </StudentText>
              <View style={styles.divider} />
              <DetailRow
                label="Horario"
                value={`${appointment.startTime} - ${appointment.endTime}`}
              />
              <DetailRow
                label="Modalidad"
                value={appointment.modality === "online" ? "En línea" : "Presencial"}
              />
              {appointment.location && <DetailRow label="Lugar" value={appointment.location} />}
              {appointment.summary && (
                <StudentText style={styles.summary}>{appointment.summary}</StudentText>
              )}
              {appointment.status && (
                <ProfessionalAppointmentFollowUp
                  key={appointment.id}
                  appointment={appointment}
                  port={mobileDependencies.professionalAgendaReader}
                />
              )}
            </View>
          ) : status === "loading" ? null : (
            <StudentText style={styles.message}>No encontramos esta actividad.</StudentText>
          )}
        </ScrollView>
      </SafeAreaView>
    </StudentFonts>
  );
}

function DetailRow({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <View style={styles.detailRow}>
      <StudentText style={styles.label}>{label}</StudentText>
      <StudentText selectable style={styles.value}>
        {value}
      </StudentText>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F7FAF9" },
  content: { flexGrow: 1, padding: 20 },
  detailCard: {
    padding: 20,
    gap: 12,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    boxShadow: "0 2px 5px rgba(24, 44, 49, 0.12)",
  },
  name: { color: "#182C31", fontSize: 24 },
  title: { color: "#087D70", fontSize: 18 },
  divider: { height: 1, backgroundColor: "#D7E1DF" },
  detailRow: { gap: 3 },
  label: { color: "#42565B", fontSize: 13 },
  value: { color: "#182C31", fontSize: 16 },
  summary: { color: "#42565B", fontSize: 16, lineHeight: 24 },
  message: { color: "#5B6C6E", fontSize: 17, textAlign: "center" },
  stateCard: {
    padding: 20,
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "#D5E0DE",
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
  },
  stateTitle: { color: "#182C31", fontSize: 19, textAlign: "center" },
  stateMessage: { color: "#5B6C6E", fontSize: 15, lineHeight: 22, textAlign: "center" },
  retryButton: {
    minHeight: 44,
    paddingHorizontal: 18,
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#087D70",
  },
  retryText: { color: "#FFFFFF", fontSize: 15 },
});
