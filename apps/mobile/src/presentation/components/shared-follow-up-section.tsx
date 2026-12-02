import { View } from "react-native";
import type { SharedFollowUp } from "../../domain/intern-accompaniment-models";
import { formatSlotDay } from "../estudiante/student-availability-formatters";
import { StudentText } from "../estudiante/student-text";

export function SharedFollowUpSection({
  records,
}: {
  readonly records: readonly SharedFollowUp[];
}) {
  return (
    <View className="gap-3">
      <StudentText accessibilityRole="header" weight="semibold">
        Seguimiento compartido
      </StudentText>
      {records.length === 0 && <StudentText>Aún no hay seguimiento compartido.</StudentText>}
      {records.map((record) => (
        <View key={record.appointmentId} className="gap-2">
          <StudentText accessibilityRole="header" weight="semibold">
            {formatSlotDay(record.appointmentStartsAt)}
          </StudentText>
          <StudentText weight="semibold">Acuerdos</StudentText>
          <StudentText selectable>
            {record.agreements.map(({ description }) => description).join("\n") || "Sin acuerdos."}
          </StudentText>
          <StudentText weight="semibold">Tareas</StudentText>
          <StudentText selectable>
            {record.tasks.map(({ description }) => description).join("\n") || "Sin tareas."}
          </StudentText>
          <StudentText weight="semibold">Próximos pasos</StudentText>
          <StudentText selectable>{record.nextSteps}</StudentText>
        </View>
      ))}
    </View>
  );
}
