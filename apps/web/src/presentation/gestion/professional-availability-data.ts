import { useEffect, useState } from "react";
import { toSpaceLabel, type AvailabilityBlock } from "../../../../../convex/domain/index.ts";
import { formatMinuteOfDay } from "./professional-availability-labels.ts";
import type {
  AgendaPort,
  ListAvailabilityResult,
  SaveBlockInput,
  SaveExceptionInput,
} from "../../application/agenda/agenda-port.ts";
import { convexClient } from "../../infrastructure/convex/convex-client.ts";
import { createConvexAgendaAdapter } from "../../infrastructure/agenda/convex-agenda-adapter.ts";
import { civilDateIssue } from "../shared/date-format.ts";

/**
 * Lectura y validación de formato del editor de disponibilidad (TI2-103).
 *
 * Un solo adaptador vigente: el de Convex (TI2-125) expone disponibilidad,
 * agenda y la lectura del catálogo de espacios contra `api.presentation.*`;
 * del catálogo solo queda simulada la escritura hasta TI2-104. La lectura
 * responde `undefined` mientras carga; los fallos técnicos se traducen al
 * estado `error` tipado y la denegación al estado `denied` genérico sin
 * detalles sensibles.
 *
 * Los validadores de formato solo revisan horas, rangos y presencia de
 * campos para dar errores legibles y accesibles. No sustituyen los
 * invariantes de Dominio (TI2-81): la autorización efectiva y las reglas de
 * duración, recurrencia y cruces viven en el Backend.
 */

let agendaPort: AgendaPort | null = null;

/** Adaptador vigente; sin Backend configurado la vista muestra un error real. */
export function getAgendaPort(): AgendaPort {
  if (agendaPort === null) {
    agendaPort = createConvexAgendaAdapter(convexClient);
  }
  return agendaPort;
}

/** Fija el adaptador en pruebas para simular lectura y guardado. */
export function setAgendaPortForTests(next: AgendaPort | null): void {
  agendaPort = next;
}

/** Último listado entregado y estado de la lectura más reciente. */
export type AvailabilityReading = {
  /** `undefined` mientras la lectura en curso no responde. */
  readonly current: ListAvailabilityResult | undefined;
  /** Último listado que entregó el Backend; se conserva si una relectura falla (TI4-70). */
  readonly lastLoaded: Extract<ListAvailabilityResult, { status: "ok" | "empty" }> | null;
};

export function useProfessionalAvailability(attempt: number): AvailabilityReading {
  const [reading, setReading] = useState<AvailabilityReading>({
    current: undefined,
    lastLoaded: null,
  });

  useEffect(() => {
    let cancelled = false;
    getAgendaPort()
      .listAvailability()
      .then(
        (next) => next,
        (): ListAvailabilityResult => ({
          status: "error",
          message: "No pudimos cargar la disponibilidad. Inténtalo de nuevo.",
        }),
      )
      .then((next) => {
        if (!cancelled) {
          setReading((previous) => ({
            current: next,
            lastLoaded:
              next.status === "ok" || next.status === "empty" ? next : previous.lastLoaded,
          }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return reading;
}

/** Sala vigente que se puede elegir en el editor, con su nombre legible. */
export type SpaceOption = { readonly id: string; readonly label: string };

/**
 * Salas que ofrece el selector del editor (TI4-70): el mismo catálogo que
 * edita Administración, que `listSpaces` entrega solo con las vigentes. Así el
 * Profesional elige una sala en vez de escribir su identificador. `undefined`
 * mientras carga.
 */
export type SpaceOptionsResult =
  | { readonly status: "ok"; readonly options: ReadonlyArray<SpaceOption> }
  | { readonly status: "empty" }
  | { readonly status: "unavailable" };

export function useActiveSpaceOptions(): SpaceOptionsResult | undefined {
  const [result, setResult] = useState<SpaceOptionsResult | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    getAgendaPort()
      .listSpaces()
      .then(
        (spaces): SpaceOptionsResult =>
          spaces.status === "ok"
            ? {
                status: "ok",
                options: spaces.spaces.map((space) => ({
                  id: space.id,
                  label: toSpaceLabel(space),
                })),
              }
            : spaces.status === "empty"
              ? { status: "empty" }
              : { status: "unavailable" },
        (): SpaceOptionsResult => ({ status: "unavailable" }),
      )
      .then((next) => {
        if (!cancelled) {
          setResult(next);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return result;
}

/** Campos del formulario de bloque tal como los edita el Profesional. */
export type BlockFormState = {
  weekday: string;
  startTime: string;
  endTime: string;
  slotMinutes: string;
  modality: string;
  spaceId: string;
};

/** Campos del formulario de excepción tal como los edita el Profesional. */
export type ExceptionFormState = {
  date: string;
  kind: string;
  blockId: string;
  startTime: string;
  endTime: string;
  slotMinutes: string;
  modality: string;
  spaceId: string;
};

export const EMPTY_BLOCK_FORM: BlockFormState = {
  weekday: "",
  startTime: "",
  endTime: "",
  slotMinutes: "",
  modality: "",
  spaceId: "",
};

export const EMPTY_EXCEPTION_FORM: ExceptionFormState = {
  date: "",
  kind: "",
  blockId: "",
  startTime: "",
  endTime: "",
  slotMinutes: "",
  modality: "",
  spaceId: "",
};

/** Texto `HH:MM` a minutos del día; `null` ante formato inválido. */
export function parseTimeToMinutes(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (match === null) {
    if (value.trim() === "24:00") {
      return 1440;
    }
    return null;
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Error legible de la fecha del formulario: distingue el formato inválido de
 * una fecha con forma correcta que no existe en el calendario, para que la
 * persona sepa qué corregir. Devuelve `undefined` cuando la fecha es real.
 */
export function dateFieldError(value: string): string | undefined {
  switch (civilDateIssue(value)) {
    case "format":
      return "Usa una fecha válida con formato AAAA-MM-DD.";
    case "impossible":
      return "Esa fecha no existe en el calendario.";
    case null:
      return undefined;
  }
}

function validateWindowFields(
  startTime: string,
  endTime: string,
  slotMinutesText: string,
  modality: string,
  spaceId: string,
  prefix: string,
): { errors: Record<string, string>; startMinute: number | null; endMinute: number | null } {
  const errors: Record<string, string> = {};
  const startMinute = parseTimeToMinutes(startTime);
  const endMinute = parseTimeToMinutes(endTime);
  if (startMinute === null) {
    errors[`${prefix}startTime`] = "Usa el formato HH:MM de 24 horas.";
  }
  if (endMinute === null) {
    errors[`${prefix}endTime`] = "Usa el formato HH:MM de 24 horas.";
  }
  if (startMinute !== null && endMinute !== null && !(startMinute < endMinute)) {
    errors[`${prefix}endTime`] = "La hora de término debe ser posterior al inicio.";
  }
  const slotMinutes = Number(slotMinutesText.trim());
  if (!Number.isInteger(slotMinutes) || slotMinutes <= 0) {
    errors[`${prefix}slotMinutes`] = "La duración debe ser un número entero mayor que cero.";
  } else if (startMinute !== null && endMinute !== null && slotMinutes > endMinute - startMinute) {
    errors[`${prefix}slotMinutes`] = "La duración no cabe en el rango indicado.";
  }
  if (modality !== "inPerson" && modality !== "online") {
    errors[`${prefix}modality`] = "Elige presencial o en línea.";
  }
  if (modality === "inPerson" && spaceId.trim() === "") {
    errors[`${prefix}spaceId`] = "Elige la sala de la atención presencial.";
  }
  if (modality === "online" && spaceId.trim() !== "") {
    errors[`${prefix}spaceId`] = "La atención en línea no lleva sala.";
  }
  return { errors, startMinute, endMinute };
}

/** Errores de formato del formulario de bloque, vacíos cuando es válido. */
export function validateBlockForm(form: BlockFormState): Record<string, string> {
  const errors: Record<string, string> = {};
  const weekdayText = form.weekday.trim();
  const weekday = weekdayText === "" ? Number.NaN : Number(weekdayText);
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    errors.weekday = "Elige un día de la semana entre domingo y sábado.";
  }
  const window = validateWindowFields(
    form.startTime,
    form.endTime,
    form.slotMinutes,
    form.modality,
    form.spaceId,
    "",
  );
  Object.assign(errors, {
    ...(window.errors.startTime !== undefined ? { startTime: window.errors.startTime } : {}),
    ...(window.errors.endTime !== undefined ? { endTime: window.errors.endTime } : {}),
    ...(window.errors.slotMinutes !== undefined ? { slotMinutes: window.errors.slotMinutes } : {}),
    ...(window.errors.modality !== undefined ? { modality: window.errors.modality } : {}),
    ...(window.errors.spaceId !== undefined ? { spaceId: window.errors.spaceId } : {}),
  });
  return errors;
}

/** Formulario de edición que parte de los datos de un bloque guardado. */
export function toBlockFormState(block: AvailabilityBlock): BlockFormState {
  return {
    weekday: String(block.weekday),
    startTime: formatMinuteOfDay(block.startMinute),
    endTime: formatMinuteOfDay(block.endMinute),
    slotMinutes: String(block.slotMinutes),
    modality: block.modality,
    spaceId: block.spaceId ?? "",
  };
}

/** Convierte el formulario válido a la entrada tipada del puerto. */
export function toSaveBlockInput(form: BlockFormState): SaveBlockInput {
  const startMinute = parseTimeToMinutes(form.startTime) ?? 0;
  const endMinute = parseTimeToMinutes(form.endTime) ?? 0;
  return {
    weekday: Number(form.weekday),
    startMinute,
    endMinute,
    slotMinutes: Number(form.slotMinutes.trim()),
    modality: form.modality as SaveBlockInput["modality"],
    ...(form.modality === "inPerson" && form.spaceId.trim() !== ""
      ? { spaceId: form.spaceId.trim() }
      : {}),
  };
}

/** Errores de formato del formulario de excepción, vacíos cuando es válido. */
export function validateExceptionForm(form: ExceptionFormState): Record<string, string> {
  const errors: Record<string, string> = {};
  const dateError = dateFieldError(form.date);
  if (dateError !== undefined) {
    errors.date = dateError;
  }
  if (form.kind !== "cancelled" && form.kind !== "added") {
    errors.kind = "Elige cancelación o agregado.";
  }
  if (form.kind === "added" && form.blockId.trim() !== "") {
    errors.blockId = "El agregado trae su propia ventana, no un bloque.";
  }
  if (form.kind === "added") {
    const window = validateWindowFields(
      form.startTime,
      form.endTime,
      form.slotMinutes,
      form.modality,
      form.spaceId,
      "",
    );
    Object.assign(errors, {
      ...(window.errors.startTime !== undefined ? { startTime: window.errors.startTime } : {}),
      ...(window.errors.endTime !== undefined ? { endTime: window.errors.endTime } : {}),
      ...(window.errors.slotMinutes !== undefined
        ? { slotMinutes: window.errors.slotMinutes }
        : {}),
      ...(window.errors.modality !== undefined ? { modality: window.errors.modality } : {}),
      ...(window.errors.spaceId !== undefined ? { spaceId: window.errors.spaceId } : {}),
    });
  }
  if (
    form.kind === "cancelled" &&
    form.modality !== "" &&
    form.modality !== "inPerson" &&
    form.modality !== "online"
  ) {
    errors.modality = "Elige presencial o en línea.";
  }
  return errors;
}

/** Convierte el formulario válido a la entrada tipada del puerto. */
export function toSaveExceptionInput(form: ExceptionFormState): SaveExceptionInput {
  if (form.kind === "added") {
    const startMinute = parseTimeToMinutes(form.startTime) ?? 0;
    const endMinute = parseTimeToMinutes(form.endTime) ?? 0;
    const modality = form.modality as SaveBlockInput["modality"];
    return {
      date: form.date.trim(),
      kind: "added",
      windows: [
        {
          startMinute,
          endMinute,
          slotMinutes: Number(form.slotMinutes.trim()),
          modality,
          ...(modality === "inPerson" && form.spaceId.trim() !== ""
            ? { spaceId: form.spaceId.trim() }
            : {}),
        },
      ],
    };
  }
  return {
    date: form.date.trim(),
    kind: "cancelled",
    ...(form.blockId.trim() === "" ? {} : { blockId: form.blockId.trim() }),
  };
}
