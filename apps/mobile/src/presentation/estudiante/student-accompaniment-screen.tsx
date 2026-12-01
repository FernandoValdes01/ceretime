import { useCallback } from "react";
import { mobileDependencies } from "@/composition/mobile-dependencies";
import { SharedFollowUpSection } from "@/presentation/components/shared-follow-up-section";
import { useAsyncResource } from "@/presentation/hooks/use-async-resource";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";

import { StudentAction, StudentScreen } from "./student-screen";
import { StudentRefreshNotice } from "./student-refresh-notice";
import { StudentText } from "./student-text";
import { formatRequestDate } from "./student-request-formatters";
import { useStudentAreaContext } from "./student-area-provider";

const accompanimentStatusLabel = {
  active: "Activo",
  paused: "Pausado",
  closed: "Cerrado",
} as const;

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <View className="gap-1 border-b border-student-border pb-4">
      <StudentText weight="semibold" className="text-student-secondary text-sm leading-[20px]">
        {label}
      </StudentText>
      <StudentText className="text-student-text text-base leading-[26px]" selectable>
        {value}
      </StudentText>
    </View>
  );
}

function StudentFollowUp({ accompanimentId }: { readonly accompanimentId: string }) {
  const reader = mobileDependencies.studentAvailabilityPort.readFollowUp;
  const read = useCallback(
    () => reader?.(accompanimentId) ?? Promise.resolve([]),
    [reader, accompanimentId],
  );
  const resource = useAsyncResource(read, Boolean(reader));
  if (!reader) return null;
  if (resource.status === "loading") return <StudentText>Cargando seguimiento…</StudentText>;
  if (resource.status === "error") {
    return <StudentAction label="Reintentar carga del seguimiento" onPress={resource.reload} />;
  }
  return <SharedFollowUpSection records={resource.data} />;
}

export default function StudentAccompanimentScreen() {
  const { requestId } = useLocalSearchParams<{ requestId: string }>();
  const { requests, accompaniments } = useStudentAreaContext();
  const request = requests.data.find((item) => item.id === requestId);
  const accompaniment =
    request?.status === "accepted"
      ? accompaniments.data.find((item) => item.requestId === request.id)
      : undefined;

  return (
    <StudentScreen onBack={router.back} showIntroduction={false} notice={<StudentRefreshNotice />}>
      {accompaniments.status === "loading" ? (
        <StudentText
          weight="semibold"
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          className="text-student-text text-xl leading-[28px]"
          selectable
        >
          Cargando acompañamiento…
        </StudentText>
      ) : null}

      {accompaniments.status === "error" ? (
        <View className="gap-4 rounded-xl border border-student-border bg-student-surface p-4">
          <StudentText
            weight="semibold"
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            className="text-student-text text-xl leading-[28px]"
            selectable
          >
            No pudimos cargar el acompañamiento
          </StudentText>
          <StudentAction label="Reintentar" onPress={accompaniments.reload} />
        </View>
      ) : null}

      {accompaniments.status === "access-denied" ? (
        <View className="gap-4 rounded-xl border border-student-border bg-student-surface p-4">
          <StudentText
            weight="semibold"
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            className="text-student-text text-xl leading-[28px]"
            selectable
          >
            No tienes acceso a este acompañamiento
          </StudentText>
          <StudentAction
            label="Volver a mis solicitudes"
            secondary
            onPress={() => router.replace("/estudiante/solicitudes")}
          />
        </View>
      ) : null}

      {(accompaniments.status === "success" || accompaniments.status === "empty") &&
      !accompaniment ? (
        <View className="gap-4 rounded-xl border border-student-border bg-student-surface p-4">
          <StudentText
            weight="semibold"
            accessibilityRole="header"
            className="text-student-text text-xl leading-[28px]"
            selectable
          >
            Acompañamiento no disponible
          </StudentText>
          <StudentText className="text-student-secondary text-base leading-[26px]" selectable>
            No hay un acompañamiento para esta solicitud en tu listado.
          </StudentText>
          <StudentAction
            label="Volver a mis solicitudes"
            secondary
            onPress={() => router.replace("/estudiante/solicitudes")}
          />
        </View>
      ) : null}

      {accompaniment ? (
        <View className="gap-4 rounded-xl border border-student-border bg-student-surface p-4">
          <StudentText
            weight="semibold"
            accessibilityRole="header"
            className="text-student-text text-xl leading-[28px]"
            selectable
          >
            Mi acompañamiento
          </StudentText>
          <DetailField label="Referencia" value={accompaniment.id} />
          {accompaniment.requestId ? (
            <DetailField label="Solicitud de origen" value={accompaniment.requestId} />
          ) : null}
          <DetailField label="Estado" value={accompanimentStatusLabel[accompaniment.status]} />
          {accompaniment.objective ? (
            <DetailField label="Objetivo" value={accompaniment.objective} />
          ) : null}
          {accompaniment.accessNeeds ? (
            <DetailField label="Necesidades de acceso" value={accompaniment.accessNeeds} />
          ) : null}
          {accompaniment.createdAt ? (
            <DetailField
              label="Fecha de apertura"
              value={formatRequestDate(accompaniment.createdAt)}
            />
          ) : null}
          {accompaniment.status === "active" && (
            <StudentAction
              label="Ver horarios y atenciones"
              onPress={() =>
                router.push({
                  pathname: "/estudiante/horarios",
                  params: { accompanimentId: accompaniment.id },
                })
              }
            />
          )}
          <StudentAction label="Volver a la solicitud" secondary onPress={() => router.back()} />
        </View>
      ) : null}
      {accompaniment && <StudentFollowUp accompanimentId={accompaniment.id} />}
    </StudentScreen>
  );
}
