import { View } from "react-native";

import { REQUEST_STATE_LABELS } from "@/domain/request-models";
import type { RequestState } from "@/domain/request-models";
import { AppIcon, type AppIconName } from "../components/app-icon";
import { StudentText } from "./student-text";

interface StudentRequestStatusPresentation {
  readonly label: string;
  readonly icon: AppIconName;
}

// La etiqueta es la del dominio compartido con Web; el icono es propio de Mobile.
const STATUS_ICONS = {
  received: "arrowDown",
  under_review: "clock",
  awaiting_information_or_acceptance: "alert",
  accepted: "circleCheck",
  referred: "arrowRight",
  closed_without_accompaniment: "circleX",
  cancelled: "minus",
} satisfies Record<RequestState, AppIconName>;

export function getStudentRequestStatusPresentation(
  status: RequestState,
): StudentRequestStatusPresentation {
  return { label: REQUEST_STATE_LABELS[status], icon: STATUS_ICONS[status] };
}

export function StudentRequestStatusIndicator({ status }: { status: RequestState }) {
  const presentation = getStudentRequestStatusPresentation(status);

  return (
    <View className="flex-row items-center gap-3 border-b border-student-border pb-4">
      <View
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="h-10 w-10 items-center justify-center rounded-full border border-student-outline bg-student-muted"
      >
        <AppIcon
          name={presentation.icon}
          testID={`student-request-status-icon-${presentation.icon}`}
          accessible={false}
          color="#0A7C70"
          size={22}
        />
      </View>
      <View className="flex-1 gap-1">
        <StudentText
          accessible={false}
          weight="semibold"
          className="text-student-secondary text-sm leading-[20px]"
          selectable={false}
        >
          Estado de la solicitud
        </StudentText>
        <StudentText
          accessible
          accessibilityRole="text"
          accessibilityLabel={`Estado de la solicitud: ${presentation.label}`}
          className="text-student-text text-base leading-[26px]"
          selectable
        >
          {presentation.label}
        </StudentText>
      </View>
    </View>
  );
}
