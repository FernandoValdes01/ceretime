import { useState } from "react";
import { Pressable, View } from "react-native";

import { isMobileAccessDenied } from "@/application/access-denied";
import type {
  AvailableSlot,
  StudentAvailabilityPort,
} from "@/application/student-availability-port";
import { useStudentAvailability } from "@/presentation/hooks/use-student-availability";
import { OperationAnnouncement } from "../accessibility/operation-announcement";
import { AppIcon } from "../components/app-icon";
import { useStudentAreaContext } from "./student-area-provider";
import {
  formatSlotDay,
  formatSlotModality,
  formatSlotPlace,
  formatSlotTimes,
  formatSpaceLocation,
} from "./student-availability-formatters";
import { StudentAction, StudentScreen } from "./student-screen";
import { StateMessage } from "./student-state-message";
import { StudentText } from "./student-text";

const introduction = {
  title: "Horarios",
  description:
    "Elige el horario de tu atención. CERETI calcula estos horarios según tus necesidades.",
} as const;

const describeSlot = (slot: AvailableSlot) =>
  `${formatSlotDay(slot.startAt)}, ${formatSlotTimes(slot)}, ${formatSlotModality(slot.modality)}, ${formatSlotPlace(slot)}`;

function SlotOption({
  slot,
  selected,
  onSelect,
}: {
  readonly slot: AvailableSlot;
  readonly selected: boolean;
  readonly onSelect: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={describeSlot(slot)}
      accessibilityState={{ checked: selected }}
      onPress={onSelect}
      className={`min-h-[64px] flex-row items-center gap-3 rounded-xl border-2 p-4 active:opacity-75 focus:border-student-focus ${selected ? "border-student-primary bg-student-successSurface" : "border-student-border bg-student-surface"}`}
      style={{ borderCurve: "continuous" }}
    >
      <View className="flex-1 gap-1">
        <StudentText weight="semibold" className="text-student-text text-lg leading-[25px]">
          {formatSlotTimes(slot)} · {formatSlotModality(slot.modality)}
        </StudentText>
        <StudentText className="text-student-secondary text-base leading-[24px]">
          {formatSlotPlace(slot)}
        </StudentText>
      </View>
      {selected ? (
        <AppIcon accessible={false} name="circleCheck" size={24} color="#00695b" />
      ) : null}
    </Pressable>
  );
}

// Resumen fijo bajo la cabecera: se ve aunque la lista esté desplazada. No confirma la reserva.
function SelectionNotice({ slot }: { readonly slot: AvailableSlot }) {
  return (
    <View
      accessible
      accessibilityLabel={`Horario elegido: ${describeSlot(slot)}`}
      className="mx-4 mb-2 gap-1 rounded-xl bg-student-successSurface p-4"
      style={{ borderCurve: "continuous" }}
    >
      <StudentText weight="semibold" className="text-student-success text-base leading-[24px]">
        Horario elegido
      </StudentText>
      <StudentText className="text-student-text text-base leading-[24px]">
        {formatSlotDay(slot.startAt)}, {formatSlotTimes(slot)} · {formatSlotModality(slot.modality)}
      </StudentText>
      {slot.space ? (
        <StudentText className="text-student-secondary text-sm leading-[21px]">
          {formatSpaceLocation(slot.space)}. {slot.space.arrivalInstructions}
        </StudentText>
      ) : null}
      <StudentText className="text-student-secondary text-sm leading-[21px]">
        La confirmación de la reserva llegará en una próxima versión de la app.
      </StudentText>
    </View>
  );
}

function LostSelectionNotice() {
  return (
    <View
      accessible
      accessibilityRole="alert"
      className="mx-4 mb-2 rounded-xl bg-student-warningSurface p-4"
      style={{ borderCurve: "continuous" }}
    >
      <StudentText className="text-student-warning text-base leading-[24px]">
        El horario que elegiste ya no está disponible. Elige otro de la lista.
      </StudentText>
    </View>
  );
}

function groupByDay(slots: readonly AvailableSlot[]) {
  const days = new Map<string, AvailableSlot[]>();
  for (const slot of slots) {
    const day = formatSlotDay(slot.startAt);
    days.set(day, [...(days.get(day) ?? []), slot]);
  }
  return [...days];
}

function AccompanimentSlots({
  port,
  accompanimentId,
}: {
  readonly port: StudentAvailabilityPort;
  readonly accompanimentId: string;
}) {
  const availability = useStudentAvailability(port, accompanimentId);
  // La elección vive aquí, no en el recurso: sobrevive a recargar y a pedir más horarios.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const slots = availability.status === "available" ? availability.slots : [];
  const selected = slots.find((slot) => slot.id === selectedId);
  const mayBeOnNextPage = availability.status === "available" && availability.hasMore;
  const settled =
    availability.status === "available" || availability.status === "no_compatible_slot";
  const selectionLost = selectedId !== null && settled && !selected && !mayBeOnNextPage;

  const denied = availability.status === "error" && isMobileAccessDenied(availability.error);
  const announcement =
    availability.status === "loading"
      ? "Cargando horarios."
      : denied
        ? "No tienes acceso a estos horarios."
        : availability.status === "error"
          ? "No pudimos cargar los horarios."
          : availability.status === "no_compatible_slot"
            ? "No hay horarios compatibles."
            : selectionLost
              ? "El horario que elegiste ya no está disponible."
              : selected
                ? `Horario elegido: ${describeSlot(selected)}`
                : "Horarios cargados.";

  return (
    <StudentScreen
      {...introduction}
      notice={
        selected ? (
          <SelectionNotice slot={selected} />
        ) : selectionLost ? (
          <LostSelectionNotice />
        ) : null
      }
    >
      <OperationAnnouncement message={announcement} />
      {availability.status === "loading" ? <StateMessage title="Cargando horarios…" /> : null}

      {denied ? (
        <StateMessage
          title="No tienes acceso a estos horarios"
          message="Vuelve al inicio o consulta con CERETI si necesitas ayuda."
        />
      ) : null}
      {availability.status === "error" && !denied ? (
        <StateMessage title="No pudimos cargar los horarios">
          <StudentAction label="Reintentar" onPress={availability.reload} />
        </StateMessage>
      ) : null}

      {availability.status === "no_compatible_slot" ? (
        <StateMessage
          title="No hay horarios compatibles"
          message={`${availability.coordination.explanation} Código de referencia: ${availability.coordination.referenceCode}.`}
        >
          {availability.coordination.channels.map((channel) => (
            <View key={channel.id} accessible className="gap-1">
              <StudentText weight="semibold" className="text-student-text text-base leading-[24px]">
                {channel.name}
              </StudentText>
              <StudentText className="text-student-secondary text-base leading-[24px]">
                {channel.hours}
                {channel.kind === "inPerson"
                  ? ` · ${formatSpaceLocation(channel.location)}`
                  : channel.kind === "email"
                    ? ` · ${channel.address}`
                    : ` · ${channel.phoneNumber}`}
              </StudentText>
            </View>
          ))}
          <StudentAction label="Actualizar horarios" secondary onPress={availability.reload} />
        </StateMessage>
      ) : null}

      {availability.status === "available" ? (
        <View accessibilityRole="radiogroup" className="gap-6">
          {groupByDay(availability.slots).map(([day, daySlots]) => (
            <View key={day} className="gap-3">
              <StudentText
                weight="semibold"
                accessibilityRole="header"
                className="text-student-text text-xl leading-[28px]"
              >
                {day}
              </StudentText>
              {daySlots.map((slot) => (
                <SlotOption
                  key={slot.id}
                  slot={slot}
                  selected={slot.id === selectedId}
                  onSelect={() => setSelectedId(slot.id)}
                />
              ))}
            </View>
          ))}
          {availability.loadMoreError ? (
            <StudentText className="text-student-error text-base leading-[24px]">
              No pudimos cargar más horarios. Intenta nuevamente.
            </StudentText>
          ) : null}
          {availability.hasMore ? (
            <StudentAction
              label={availability.loadingMore ? "Cargando más horarios…" : "Ver más horarios"}
              secondary
              disabled={availability.loadingMore}
              onPress={() => void availability.loadMore()}
            />
          ) : null}
          <StudentAction label="Actualizar horarios" secondary onPress={availability.reload} />
        </View>
      ) : null}
    </StudentScreen>
  );
}

/** Horarios del acompañamiento activo del Estudiante; sin uno, explica por qué no hay qué elegir. */
export default function StudentAvailabilityScreen({
  port,
}: {
  readonly port: StudentAvailabilityPort;
}) {
  const { accompaniments } = useStudentAreaContext();
  const active = accompaniments.data.find((accompaniment) => accompaniment.status === "active");

  if (accompaniments.status === "success" && active) {
    return <AccompanimentSlots port={port} accompanimentId={active.id} />;
  }
  return (
    <StudentScreen {...introduction}>
      <OperationAnnouncement
        message={accompaniments.status === "loading" ? "Cargando tus acompañamientos." : null}
      />
      {accompaniments.status === "loading" ? <StateMessage title="Cargando…" /> : null}
      {accompaniments.status === "error" ? (
        <StateMessage title="No pudimos cargar tus acompañamientos">
          <StudentAction label="Reintentar" onPress={accompaniments.reload} />
        </StateMessage>
      ) : null}
      {accompaniments.status === "access-denied" ? (
        <StateMessage
          title="No tienes acceso a tus acompañamientos"
          message="Vuelve al inicio o consulta con CERETI si necesitas ayuda."
        />
      ) : null}
      {accompaniments.status === "empty" || (accompaniments.status === "success" && !active) ? (
        <StateMessage
          title="Aún no tienes un acompañamiento activo"
          message="Cuando un profesional acepte tu solicitud, podrás elegir un horario aquí."
        />
      ) : null}
    </StudentScreen>
  );
}
