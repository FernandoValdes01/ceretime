import type { ReactNode } from "react";
import { View } from "react-native";

import { StudentText } from "./student-text";

// Tarjeta de estado de una lista del Estudiante: carga, error, vacío o acceso denegado.
export function StateMessage({
  title,
  message,
  children,
}: {
  title: string;
  message?: string;
  children?: ReactNode;
}) {
  return (
    <View
      className="gap-4 rounded-xl border border-student-border bg-student-surface p-4"
      style={{ borderCurve: "continuous" }}
    >
      <StudentText
        weight="semibold"
        accessibilityRole="header"
        className="text-student-text text-xl leading-[28px]"
        selectable
      >
        {title}
      </StudentText>
      {message ? (
        <StudentText className="text-student-secondary text-base leading-[26px]" selectable>
          {message}
        </StudentText>
      ) : null}
      {children}
    </View>
  );
}
