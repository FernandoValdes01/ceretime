import { StyleSheet, View } from "react-native";

import type { StaffAccount } from "@/domain/administrator-account-models";
import { AppIcon, type AppIconName } from "@/presentation/components/app-icon";
import { StudentText } from "@/presentation/estudiante/student-text";

const presentations: Record<
  StaffAccount["status"],
  { label: string; icon: AppIconName; color: string; background: string }
> = {
  pending: { label: "Pendiente", icon: "clock", color: "#704336", background: "#FFF3D8" },
  enabled: { label: "Habilitada", icon: "circleCheck", color: "#087D70", background: "#E8F4F1" },
  disabled: { label: "Revocada", icon: "circleX", color: "#8A2B1F", background: "#FBE9E7" },
};

// El estado se dice con icono y palabra, no solo con color.
export function AccountStatusBadge({ status }: { readonly status: StaffAccount["status"] }) {
  const { label, icon, color, background } = presentations[status];
  return (
    <View
      accessible
      accessibilityLabel={`Estado: ${label}`}
      style={[styles.badge, { backgroundColor: background }]}
    >
      <AppIcon accessible={false} color={color} name={icon} size={16} />
      <StudentText accessible={false} weight="semibold" style={[styles.text, { color }]}>
        {label}
      </StudentText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
  },
  text: { fontSize: 13, lineHeight: 17 },
});
