import { useCallback, useRef, useState } from "react";
import { TextInput, View } from "react-native";
import type { ProfessionalAgendaReader } from "@/application/professional-agenda-port";
import type { ProfessionalAgendaAppointmentViewModel } from "@/application/professional-agenda-view-models";
import { useAsyncResource } from "../hooks/use-async-resource";
import { StudentAction } from "../estudiante/student-screen";
import { StudentText } from "../estudiante/student-text";

const lines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

export function ProfessionalAppointmentFollowUp({
  appointment,
  port,
}: {
  readonly appointment: ProfessionalAgendaAppointmentViewModel;
  readonly port: ProfessionalAgendaReader;
}) {
  const [openedAt] = useState(Date.now);
  const [status, setStatus] = useState(appointment.status);
  const [agreements, setAgreements] = useState("");
  const [tasks, setTasks] = useState("");
  const [nextSteps, setNextSteps] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const inFlight = useRef(false);

  async function submit(change: () => Promise<void>, success: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setMessage("");
    try {
      await change();
      setMessage(success);
    } catch {
      setMessage("No pudimos guardar los cambios. Revisa la atención e intenta nuevamente.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const record = port.recordAttendance;
  const save = port.saveFollowUp;
  const canFollowUp = status === "completed" || status?.startsWith("no_show");
  const readFollowUp = useCallback(
    () => port.hasFollowUp?.(appointment.id) ?? Promise.resolve(false),
    [port, appointment.id],
  );
  const followUp = useAsyncResource(readFollowUp, canFollowUp && Boolean(save));

  const canRecord =
    record &&
    appointment.endAt !== undefined &&
    appointment.endAt <= openedAt &&
    (status === "scheduled" || status === "rescheduled");

  return (
    <View className="gap-3">
      {canRecord && (
        <>
          <StudentText accessibilityRole="header" weight="semibold">
            Asistencia
          </StudentText>
          <StudentAction
            label="Registrar asistencia"
            disabled={pending}
            onPress={() => {
              void submit(async () => {
                await record(appointment.id, "completed");
                setStatus("completed");
              }, "Asistencia registrada.");
            }}
          />
          <StudentAction
            label="Registrar inasistencia"
            secondary
            disabled={pending}
            onPress={() => {
              void submit(async () => {
                await record(appointment.id, "no_show");
                setStatus("no_show");
              }, "Inasistencia registrada.");
            }}
          />
        </>
      )}
      {canFollowUp && save && !saved && followUp.status === "error" && (
        <StudentAction
          label="Reintentar carga del seguimiento"
          secondary
          onPress={followUp.reload}
        />
      )}
      {canFollowUp && save && !saved && followUp.status === "loading" && (
        <StudentText>Cargando seguimiento…</StudentText>
      )}
      {followUp.data === true && (
        <StudentText>El seguimiento de esta atención ya está guardado.</StudentText>
      )}
      {canFollowUp && save && !saved && followUp.data === false && (
        <>
          <StudentText accessibilityRole="header" weight="semibold">
            Seguimiento de la atención
          </StudentText>
          <FollowUpInput
            label="Acuerdos (uno por línea)"
            value={agreements}
            onChange={setAgreements}
          />
          <FollowUpInput
            label="Tareas para el Estudiante (una por línea)"
            value={tasks}
            onChange={setTasks}
          />
          <FollowUpInput label="Próximos pasos" value={nextSteps} onChange={setNextSteps} />
          <FollowUpInput
            label="Nota interna (opcional)"
            value={internalNote}
            onChange={setInternalNote}
          />
          <StudentAction
            label="Guardar seguimiento"
            disabled={pending || !nextSteps.trim()}
            onPress={() => {
              void submit(async () => {
                await save(appointment.id, {
                  agreements: lines(agreements),
                  tasks: lines(tasks),
                  nextSteps: nextSteps.trim(),
                  internalNote: internalNote.trim(),
                });
                setSaved(true);
                setInternalNote("");
              }, "Seguimiento guardado.");
            }}
          />
        </>
      )}
      {message !== "" && <StudentText accessibilityLiveRegion="polite">{message}</StudentText>}
    </View>
  );
}

function FollowUpInput({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (text: string) => void;
}) {
  return (
    <View className="gap-1">
      <StudentText>{label}</StudentText>
      <TextInput
        accessibilityLabel={label}
        className="min-h-16 rounded-lg border border-student-border bg-student-surface p-3 text-base text-student-text"
        multiline
        textAlignVertical="top"
        value={value}
        onChangeText={onChange}
      />
    </View>
  );
}
