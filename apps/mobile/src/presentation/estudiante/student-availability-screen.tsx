import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { MAX_APPOINTMENT_PROFESSIONALS } from "../../../../../convex/domain/index";
import type { ProfessionalAccompaniment } from "@/domain/professional-accompaniment-models";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, Pressable, View } from "react-native";

import { isMobileAccessDenied } from "@/application/access-denied";
import { mobileDependencies } from "@/composition/mobile-dependencies";
import type {
  AvailableSlot,
  StudentAppointment,
  StudentAvailabilityPort,
} from "@/application/student-availability-port";
import { useAsyncResource } from "@/presentation/hooks/use-async-resource";
import { useStudentAvailability } from "@/presentation/hooks/use-student-availability";
import { OperationAnnouncement } from "../accessibility/operation-announcement";
import { AppIcon } from "../components/app-icon";
import { mobileOperationErrorCode, toMobileOperationError } from "../to-mobile-operation-error";
import { useStudentAreaContext } from "./student-area-provider";
import {
  civilDate,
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

function RefreshOnFocus({ refresh }: { readonly refresh: () => void }) {
  const hasFocused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (hasFocused.current) refresh();
      hasFocused.current = true;
    }, [refresh]),
  );
  return null;
}

export function AccompanimentSlots({
  port,
  accompanimentId,
  coordination,
  onBack,
  refreshWhenFocused,
}: {
  readonly port: StudentAvailabilityPort;
  readonly accompanimentId: string;
  readonly coordination?: NonNullable<ProfessionalAccompaniment["coordination"]>;
  readonly onBack?: () => void;
  readonly refreshWhenFocused?: boolean;
}) {
  const professionalId = coordination?.professionalId;
  const [additionalProfessionalIds, setAdditionalProfessionalIds] = useState<readonly string[]>([]);
  const availability = useStudentAvailability(port, accompanimentId, professionalId);
  // La elección vive aquí, no en el recurso: sobrevive a recargar y a pedir más horarios.
  const readAppointments = useCallback(() => {
    const now = Date.now();
    return (
      port.readAppointments?.(accompanimentId, civilDate(now), civilDate(now, 89)) ??
      Promise.resolve([])
    );
  }, [port, accompanimentId]);
  const appointments = useAsyncResource(
    readAppointments,
    Boolean(port.readAppointments && !professionalId),
  );
  const reloadSlots = availability.reload;
  const reloadAppointments = appointments.reload;
  const refresh = useCallback(() => {
    reloadSlots();
    reloadAppointments();
  }, [reloadSlots, reloadAppointments]);
  useEffect(() => {
    if (!port.readAppointments) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => subscription.remove();
  }, [port, refresh]);
  const [rescheduling, setRescheduling] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const bookingInFlight = useRef(false);
  const [booking, setBooking] = useState(false);
  const [bookingMessage, setBookingMessage] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const slots = availability.status === "available" ? availability.slots : [];
  const selected = slots.find((slot) => slot.id === selectedId);
  const mayBeOnNextPage = availability.status === "available" && availability.hasMore;
  const settled =
    availability.status === "available" || availability.status === "no_compatible_slot";
  const selectionLost = selectedId !== null && settled && !selected && !mayBeOnNextPage;

  async function performAppointmentChange(
    change: () => Promise<void>,
    success: string,
    { failure = "No pudimos actualizar la atención. Intenta nuevamente.", takesSlot = false } = {},
  ) {
    if (bookingInFlight.current) return;
    bookingInFlight.current = true;
    setBooking(true);
    setBookingMessage(null);
    try {
      await change();
      setRescheduling(null);
      setCancelling(null);
      setBookingMessage(success);
    } catch (error) {
      const code = mobileOperationErrorCode(error);
      if (isMobileAccessDenied(error)) {
        setBookingMessage("No tienes permiso para realizar esta acción.");
      } else if (takesSlot && (code === "conflict" || code === "no_availability")) {
        setBookingMessage("El horario ya no está disponible. Elige otro de la lista.");
      } else {
        setBookingMessage(toMobileOperationError(error, failure).message);
      }
    } finally {
      setSelectedId(null);
      bookingInFlight.current = false;
      setBooking(false);
      refresh();
    }
  }

  async function confirmBooking() {
    if (!selected) return;
    if (rescheduling && port.rescheduleAppointment) {
      const change = port.rescheduleAppointment;
      await performAppointmentChange(() => change(rescheduling, selected), "Atención reagendada.", {
        takesSlot: true,
      });
    } else if (!rescheduling && port.bookSlot) {
      const book = port.bookSlot;
      await performAppointmentChange(
        () => book(accompanimentId, selected, additionalProfessionalIds),
        "Atención reservada.",
        { takesSlot: true },
      );
    }
  }

  function appointmentActions(appointment: StudentAppointment) {
    const cancel = port.cancelAppointment;
    const addToCalendar = port.addToGoogleCalendar;
    const download = port.downloadCalendarFile;
    return (
      <View key={appointment.id} className="gap-2">
        <StudentText>
          {formatSlotDay(appointment.startAt)} · {formatSlotTimes(appointment)} ·{" "}
          {formatSlotModality(appointment.modality)}
        </StudentText>
        {port.rescheduleAppointment && (
          <StudentAction
            label="Reagendar"
            secondary
            disabled={booking}
            onPress={() => {
              setSelectedId(null);
              setCancelling(null);
              setBookingMessage("Elige un nuevo horario para tu atención.");
              setRescheduling(appointment.id);
            }}
          />
        )}
        {addToCalendar && (
          <StudentAction
            label="Añadir a Google Calendar"
            secondary
            disabled={booking}
            onPress={() => {
              void performAppointmentChange(
                async () => {
                  if (!(await addToCalendar(appointment.id))) {
                    throw new Error("calendar_unavailable");
                  }
                },
                "Atención guardada en Google Calendar.",
                {
                  failure:
                    "No pudimos conectar Google Calendar. Revisa el vínculo de tu cuenta en CERETI Web.",
                },
              );
            }}
          />
        )}
        {download && Platform.OS === "android" && (
          <StudentAction
            label="Descargar archivo de calendario"
            secondary
            disabled={booking}
            onPress={() => {
              void performAppointmentChange(
                async () => {
                  if (!(await download(appointment.id))) {
                    throw new Error("calendar_folder_not_selected");
                  }
                },
                "Archivo de calendario guardado.",
                { failure: "No se guardó el archivo. Elige una carpeta para descargarlo." },
              );
            }}
          />
        )}
        {cancel && (
          <StudentAction
            label={cancelling === appointment.id ? "Confirmar cancelación" : "Cancelar atención"}
            secondary
            disabled={booking}
            onPress={() => {
              if (cancelling === appointment.id) {
                void performAppointmentChange(() => cancel(appointment.id), "Atención cancelada.");
                return;
              }
              setRescheduling(null);
              setSelectedId(null);
              setCancelling(appointment.id);
              setBookingMessage("Confirma si quieres cancelar la atención.");
            }}
          />
        )}
      </View>
    );
  }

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
      {...(professionalId
        ? {
            title: "Coordinar atención",
            description: "Elige un horario compatible con el acompañamiento.",
          }
        : introduction)}
      onBack={onBack}
      notice={
        selected ? (
          <SelectionNotice slot={selected} />
        ) : selectionLost ? (
          <LostSelectionNotice />
        ) : null
      }
    >
      {refreshWhenFocused && <RefreshOnFocus refresh={refresh} />}
      <OperationAnnouncement message={bookingMessage ?? announcement} />
      {bookingMessage && <StudentText>{bookingMessage}</StudentText>}
      {port.readAppointments && !professionalId && (
        <StateMessage title="Mis próximas atenciones">
          {appointments.status === "loading" && <StudentText>Cargando atenciones…</StudentText>}
          {appointments.status === "error" && (
            <StudentAction label="Reintentar carga de atenciones" onPress={appointments.reload} />
          )}
          {appointments.status === "success" && appointments.data.length === 0 && (
            <StudentText>Aún no tienes atenciones programadas.</StudentText>
          )}
          {appointments.data?.map(appointmentActions)}
          {rescheduling && (
            <StudentAction
              label="Volver a reservar"
              secondary
              disabled={booking}
              onPress={() => {
                setRescheduling(null);
                setSelectedId(null);
                setBookingMessage(null);
              }}
            />
          )}
        </StateMessage>
      )}
      {!!coordination?.colleagues.length && (
        <StateMessage title="Profesionales adicionales">
          {coordination.colleagues.map(({ id, fullName }) => {
            const included = additionalProfessionalIds.includes(id);
            return (
              <StudentAction
                key={id}
                label={included ? `Retirar a ${fullName}` : `Añadir a ${fullName}`}
                secondary
                disabled={
                  booking ||
                  (!included &&
                    additionalProfessionalIds.length >= MAX_APPOINTMENT_PROFESSIONALS - 1)
                }
                onPress={() =>
                  setAdditionalProfessionalIds((current) =>
                    included ? current.filter((candidate) => candidate !== id) : [...current, id],
                  )
                }
              />
            );
          })}
        </StateMessage>
      )}
      {selected && port.bookSlot && (
        <StudentAction
          label={
            booking
              ? "Guardando…"
              : rescheduling
                ? "Confirmar cambio de horario"
                : "Confirmar reserva"
          }
          disabled={booking}
          onPress={() => void confirmBooking()}
        />
      )}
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
          <StudentAction label="Actualizar horarios" secondary onPress={refresh} />
        </StateMessage>
      ) : null}

      {availability.status === "available" ? (
        <View accessibilityRole="radiogroup" className="gap-6">
          {availability.slots.length === 0 && !availability.hasMore && (
            <StudentText>No quedan horarios disponibles para este período.</StudentText>
          )}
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
                  onSelect={() => {
                    if (bookingInFlight.current) return;
                    setBookingMessage(null);
                    setSelectedId(slot.id);
                  }}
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
          <StudentAction label="Actualizar horarios" secondary onPress={refresh} />
        </View>
      ) : null}
    </StudentScreen>
  );
}

/** Horarios del acompañamiento activo del Estudiante; sin uno, explica por qué no hay qué elegir. */
export function StudentAvailability({
  port,
  accompanimentId,
  refreshWhenFocused,
}: {
  readonly port: StudentAvailabilityPort;
  readonly accompanimentId?: string;
  readonly refreshWhenFocused?: boolean;
}) {
  const { accompaniments } = useStudentAreaContext();
  const active = accompaniments.data.find(
    (accompaniment) =>
      accompaniment.status === "active" &&
      (!accompanimentId || accompaniment.id === accompanimentId),
  );

  if (accompaniments.status === "success" && active) {
    return (
      <AccompanimentSlots
        key={active.id}
        port={port}
        accompanimentId={active.id}
        refreshWhenFocused={refreshWhenFocused}
      />
    );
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

// Ruta de horarios: un `accompanimentId` en la URL elige el acompañamiento activo que se muestra.
export default function StudentAvailabilityScreen() {
  const { accompanimentId } = useLocalSearchParams<{ accompanimentId?: string }>();
  return (
    <StudentAvailability
      port={mobileDependencies.studentAvailabilityPort}
      accompanimentId={accompanimentId}
      refreshWhenFocused
    />
  );
}
