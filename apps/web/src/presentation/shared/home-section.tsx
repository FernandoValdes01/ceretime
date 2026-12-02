import type { ReactNode } from "react";
import type { AgendaAppointment } from "../../application/agenda/agenda-port.ts";
import {
  appointmentStatusLabel,
  formatAppointmentDateTime,
  modalityLabel,
} from "../estudiante/agenda-labels.ts";
import { agendaDayParts } from "./date-format.ts";
import { HOME_CHIP } from "./home-classes.ts";
import { Icon, type IconName } from "./icon.tsx";

/**
 * Piezas comunes de los inicios por rol (TI2-177). El estudiante y el
 * profesional muestran sus próximas atenciones con el mismo bloque de fecha
 * del mockup; cada uno pone su propio enlace al detalle alrededor.
 */

/** Título de sección con su ícono; el ícono es decorativo. */
export function HomeSectionTitle({
  id,
  icon,
  children,
}: {
  id: string;
  icon: IconName;
  children: ReactNode;
}) {
  return (
    <h2 id={id} className="m-0 flex items-center gap-3 text-primary">
      <Icon name={icon} className="size-7" />
      <span className="text-on-surface">{children}</span>
    </h2>
  );
}

/**
 * Contenido de la tarjeta de una atención: bloque de fecha visual, estado como
 * texto, fecha completa con su zona, modalidad y sala. El bloque de fecha es
 * decorativo porque la fecha completa ya está en texto.
 */
export function AppointmentPreviewContent({
  appointment,
  spaceLabel,
}: {
  appointment: AgendaAppointment;
  spaceLabel: string | undefined;
}) {
  const { day, month } = agendaDayParts(appointment.startAt);
  return (
    <>
      <span
        aria-hidden="true"
        className="flex w-20 shrink-0 flex-col items-center justify-center rounded-[0.75rem] bg-primary py-3 leading-tight font-semibold text-on-primary"
      >
        <span className="text-3xl">{day}</span>
        <span className="text-sm uppercase">{month}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className={HOME_CHIP}>
          <Icon name="circle-check" className="size-4" />
          {appointmentStatusLabel(appointment.status)}
        </span>
        <span className="font-semibold">
          {formatAppointmentDateTime(appointment.startAt, appointment.endAt)}
        </span>
        <span className="flex items-start gap-2 text-on-surface-variant">
          <Icon name={appointment.modality === "online" ? "video" : "map-pin"} />
          {spaceLabel === undefined
            ? modalityLabel(appointment.modality)
            : `${modalityLabel(appointment.modality)} · ${spaceLabel}`}
        </span>
      </span>
      <span className="hidden items-center gap-2 font-semibold text-primary underline sm:inline-flex">
        Ver detalle
        <Icon name="arrow-right" />
      </span>
    </>
  );
}
