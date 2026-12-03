import { StyleSheet, View } from "react-native";

import type { ProfessionalAccompaniment } from "@/domain/professional-accompaniment-models";
import { ACCOMPANIMENT_STATUS_LABELS, type AccompanimentStatus } from "@/domain/request-models";
import { AppIcon, type AppIconName } from "@/presentation/components/app-icon";
import { StudentText } from "@/presentation/estudiante/student-text";

export const professionalAccompanimentStatusPresentations = {
  active: { label: ACCOMPANIMENT_STATUS_LABELS.active, icon: "circleCheck" },
  paused: { label: ACCOMPANIMENT_STATUS_LABELS.paused, icon: "clock" },
  closed: { label: ACCOMPANIMENT_STATUS_LABELS.closed, icon: "circleX" },
} satisfies Record<AccompanimentStatus, { label: string; icon: AppIconName }>;

export function ProfessionalAccompanimentStatusBadge({
  status,
  accessible = true,
}: Pick<ProfessionalAccompaniment, "status"> & { readonly accessible?: boolean }) {
  const presentation = professionalAccompanimentStatusPresentations[status];

  return (
    <View
      accessible={accessible}
      accessibilityLabel={accessible ? `Estado: ${presentation.label}` : undefined}
      style={styles.statusBadge}
    >
      <AppIcon
        accessible={false}
        color="#087D70"
        name={presentation.icon}
        size={16}
        strokeWidth={2.2}
      />
      <StudentText weight="semibold" style={styles.statusText}>
        {presentation.label}
      </StudentText>
    </View>
  );
}

const styles = StyleSheet.create({
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: "#E8F4F1",
  },
  statusText: { color: "#087D70", fontSize: 12, lineHeight: 16 },
});
