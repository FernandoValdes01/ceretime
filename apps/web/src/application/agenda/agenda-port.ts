import {
  CONFLICT_ERROR_CODE,
  NO_AVAILABILITY_ERROR_CODE,
  type Appointment,
  type AppointmentRejectionCause,
  type AppointmentStatus,
  type AvailabilityBlock,
  type AvailabilityException,
  type AvailabilityExceptionKind,
  type AvailabilitySlot,
  type AvailabilityWindow,
  type JustificationDecision,
  type OfficialChannelCoordination,
  type PublicApiError,
  type Space,
  type SpaceFields,
} from "../../../../../convex/domain/index.ts";

/**
 * Contrato de capacidades de agenda del cliente Web (TI2-101, TI2-102,
 * TI2-103, TI2-04, TI2-113, TI2-115, TI2-163).
 *
 * Es únicamente el contrato para poder sustituir el adaptador ficticio por
 * la API real (TI2-123/TI2-125): deriva tipos compartidos y no implementa
 * reglas de disponibilidad, cruces, transiciones ni autorización. TI2-102
 * extiende este mismo archivo con la reserva, TI2-103 con bloques y
 * excepciones, TI2-04 con espacios, TI2-113 completa los desenlaces de la
 * reserva y agrega la cancelación visible, y TI2-115 con la agenda del
 * Profesional; no crear otro puerto por operación. La vista propia del Estudiante (TI2-114) reutiliza
 * `listAppointments`/`getAppointment` sin capacidades nuevas: el rol queda
 * resuelto por el Backend. TI2-163 suma el cambio de horario, el motivo de la
 * cancelación, la entrega de la justificación y el acceso en línea del
 * Estudiante. TI2-164 suma la coordinación con profesionales adicionales, la
 * revisión de la justificación y el enlace de Google Meet del Profesional.
 */

/** Filtro de modalidad de la búsqueda; `all` es solo vista del cliente. */
export const SLOT_MODALITY_FILTER_VALUES = ["all", "inPerson", "online"] as const;

export type SlotModalityFilter = (typeof SLOT_MODALITY_FILTER_VALUES)[number];

/** Cupo consultable: subconjunto visible de `AvailabilitySlot` más etiqueta. */
export type AgendaSlot = Pick<
  AvailabilitySlot,
  "id" | "professionalId" | "date" | "startAt" | "endAt" | "modality"
> & {
  /** Referencia opaca del espacio: la reserva la reenvía, la UI no la imprime. */
  readonly spaceId?: string;
  /** Resumen legible del espacio; ausente en modalidad en línea. */
  readonly spaceLabel?: string;
  /**
   * Ubicación y acceso de la sala que entrega la búsqueda (TI2-144): campus,
   * edificio, piso, sala, condiciones e instrucciones de llegada. Ausente en
   * modalidad en línea.
   */
  readonly space?: SpaceFields;
};

/**
 * Contexto que exige la API real para buscar (TI2-123). Es opcional porque el
 * adaptador ficticio no lo usa; el adaptador Convex responde error sin él. La
 * autorización de ambos identificadores es del Backend.
 */
export type SlotSearchContext = {
  readonly accompanimentId: string;
  readonly professionalIds: ReadonlyArray<string>;
};

/**
 * Profesionales con quienes reservar en un acompañamiento (TI2-123). `none`
 * indica que no hay ninguno reservable: no se inventa uno.
 */
export type BookingProfessionalsResult =
  | { readonly status: "ok"; readonly professionalIds: ReadonlyArray<string> }
  | { readonly status: "none" }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly message: string };

/** Filtro de la búsqueda de cupos. */
export type SlotSearchFilter = {
  readonly modality: SlotModalityFilter;
  readonly context?: SlotSearchContext;
};

/**
 * Respuesta tipada de la búsqueda: vacío, falta de cupo y denegación son
 * distintos. La denegación llega sin motivo y sin revelar existencia. La falta
 * de cupo trae, cuando la entrega el Backend, la coordinación por canal oficial
 * (TI2-144): motivo, explicación, código de referencia y canales.
 */
export type SlotSearchResult =
  | {
      readonly status: "ok";
      readonly slots: ReadonlyArray<AgendaSlot>;
      /**
       * Cursor de la página siguiente, si la hay (TI4-70): la vista la pide
       * solo cuando la persona quiere ver más horarios.
       */
      readonly nextCursor?: string;
    }
  | { readonly status: "empty" }
  | {
      readonly status: "no_availability";
      readonly code: typeof NO_AVAILABILITY_ERROR_CODE;
      readonly coordination?: OfficialChannelCoordination;
    }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly message: string };

/** Selección que el formulario de reserva consume (TI2-102). */
export type AgendaSlotSelection = {
  readonly slotId: string;
};

/**
 * Entrada única del comando de reserva (TI2-102). Definida una sola vez
 * para búsqueda y formulario: no duplicar este comando. `booking` lleva lo que
 * exige la API real (TI2-123): el cupo elegido en la búsqueda y su
 * acompañamiento; el adaptador Convex responde error sin él.
 */
export type ReserveSlotInput = {
  readonly slotId: string;
  readonly booking?: {
    readonly accompanimentId: string;
    readonly slot: AgendaSlot;
    /**
     * Profesionales que se suman a la atención coordinada por el Profesional
     * (TI2-142, TI2-164). El Backend confirma que cada uno sigue asignado y que
     * su disponibilidad cubre el cupo; un Estudiante que los envía es denegado.
     */
    readonly additionalProfessionalIds?: ReadonlyArray<string>;
  };
};

/** Confirmación de reserva: proyección necesaria de `Appointment`. */
export type ReservationConfirmation = Pick<
  Appointment,
  "id" | "slotId" | "professionalId" | "modality" | "startAt" | "endAt"
>;

/**
 * Respuesta tipada de la reserva (TI2-102, estados completados TI2-113):
 * confirmación, conflicto reciente, falta de cupo, denegación y fallo
 * técnico son estados distintos y no se confunden. Conflicto y falta de
 * cupo llevan el código canónico del dominio compartido; la denegación
 * llega sin motivo y sin revelar existencia, y el resto conserva el error
 * público compartido. El comando de reserva sigue siendo único.
 */
export type ReserveSlotResult =
  | { readonly status: "confirmed"; readonly reservation: ReservationConfirmation }
  | { readonly status: "conflict"; readonly code: typeof CONFLICT_ERROR_CODE }
  | { readonly status: "no_availability"; readonly code: typeof NO_AVAILABILITY_ERROR_CODE }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly error: PublicApiError };

/**
 * Entrada de la cancelación visible (TI2-113): referencia opaca a la
 * reserva confirmada, devuelta por el comprobante. La UI nunca prueba
 * propiedad con ella: la autorización efectiva es del Backend. El motivo
 * (TI2-163) viaja solo si la persona lo escribió; si es obligatorio lo decide
 * la transición del dominio y el Backend lo exige de nuevo.
 */
export type CancelReservationInput = {
  readonly reservationId: string;
  readonly reason?: string;
};

/**
 * Resultado tipado de la cancelación visible (TI2-113): la denegación llega sin motivo y el resto conserva el error público
 * compartido. Nunca revela datos de terceros ni motivo interno.
 */
export type CancelReservationResult =
  | { readonly status: "cancelled" }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly error: PublicApiError };

/**
 * Entrada del cambio de horario del Estudiante (TI2-163): la atención que se
 * mueve y el cupo elegido en la misma búsqueda de la reserva. El Backend
 * revalida el cupo con la regla de la reserva y descuenta la atención que se
 * mueve; la UI no decide compatibilidad ni cruces.
 */
export type RescheduleAppointmentInput = {
  readonly appointmentId: string;
  readonly slot: AgendaSlot;
};

/**
 * Resultado del cambio de horario: los mismos desenlaces de la reserva. Si
 * falla, la atención conserva su horario anterior en el Backend.
 */
export type RescheduleAppointmentResult =
  | { readonly status: "rescheduled"; readonly appointmentId: string }
  | { readonly status: "conflict"; readonly code: typeof CONFLICT_ERROR_CODE }
  | { readonly status: "no_availability"; readonly code: typeof NO_AVAILABILITY_ERROR_CODE }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly error: PublicApiError };

/**
 * Entrega de la justificación de una inasistencia (TI2-119, TI2-163). El
 * respaldo no se sube: `supportingDocumentReceived` declara que se entregó por
 * un canal institucional. El plazo lo decide el Backend con su reloj.
 */
export type SubmitAppointmentJustificationInput = {
  readonly appointmentId: string;
  readonly explanation: string;
  readonly supportingDocumentReceived: boolean;
};

export type SubmitAppointmentJustificationResult =
  | { readonly status: "submitted" }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly error: PublicApiError };

/**
 * Revisión de la justificación por el Profesional asignado (TI2-119, TI2-164).
 * Rechazar una entrega exige explicación; sin entrega, `rejected` cierra una
 * inasistencia cuyo plazo venció. El Backend decide plazo y estado.
 */
export type ReviewAppointmentJustificationInput = {
  readonly appointmentId: string;
  readonly review: JustificationDecision;
  readonly explanation?: string;
};

export type ReviewAppointmentJustificationResult =
  | { readonly status: "reviewed" }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly error: PublicApiError };

/**
 * Enlace de Google Meet que el Profesional agrega o reemplaza en una atención
 * en línea (TI2-142, TI2-164). El Backend valida dominio, código y que no esté
 * en otra atención, y avisa al Estudiante.
 */
export type SetOnlineAccessLinkInput = {
  readonly appointmentId: string;
  readonly link: string;
};

export type SetOnlineAccessLinkResult =
  | { readonly status: "saved" }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly error: PublicApiError };

/**
 * Acceso a la atención en línea (TI2-142): el enlace privado solo viaja cuando
 * está disponible y solo a quienes participan de la atención.
 */
export type OnlineAccessResult =
  | { readonly status: "pending" }
  | { readonly status: "available"; readonly link: string }
  | { readonly status: "not_applicable" }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly message: string };

/**
 * Archivo `.ics` de una atención para el calendario personal de quien la
 * participa. El Backend decide quién puede descargarlo y lleva solo título
 * genérico y horario.
 */
export type AppointmentCalendarFileResult =
  | {
      readonly status: "ok";
      readonly file: { readonly fileName: string; readonly content: string };
    }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly message: string };

/**
 * Entrada del editor de bloques (TI2-103): forma tipada sin identidad ni
 * propiedad. El profesional dueño lo asigna el Backend; la interfaz nunca
 * envía `professionalId` como prueba de propiedad ni decide permisos de otro
 * profesional. `version` la fija el adaptador con el contrato vigente.
 */
export type SaveBlockInput = Pick<
  AvailabilityBlock,
  "weekday" | "startMinute" | "endMinute" | "slotMinutes" | "modality"
> & {
  readonly spaceId?: string;
};

/**
 * Entrada del editor de excepciones (TI2-103): fecha civil y clase con su
 * ventana propia cuando es agregado. Sin identidad de profesional por el
 * mismo motivo que los bloques.
 */
export type SaveExceptionInput = Pick<AvailabilityException, "date" | "kind"> & {
  readonly blockId?: string;
  readonly windows?: ReadonlyArray<AvailabilityWindow>;
};

/**
 * Excepción tal como la lee el editor: con el identificador que la retira
 * (`removeException`). El contrato del dominio no lo trae porque las demás
 * lecturas no lo necesitan.
 */
export type EditorAvailabilityException = AvailabilityException & { readonly id: string };

/** Lectura del editor: bloques vigentes y excepciones del profesional vigente. */
export type ListAvailabilityResult =
  | {
      readonly status: "ok";
      readonly blocks: ReadonlyArray<AvailabilityBlock>;
      readonly exceptions: ReadonlyArray<EditorAvailabilityException>;
    }
  | { readonly status: "empty" }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly message: string };

/**
 * Guardado de un bloque nuevo. El éxito se confirma con la respuesta de la
 * mutación (TI4-70): una lectura posterior que falle no convierte el guardado
 * en error ni invita a escribir de nuevo; la vista se relee aparte.
 */
export type SaveBlockResult =
  | { readonly status: "saved"; readonly blockId: string }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly error: PublicApiError };

/** Guardado de una excepción nueva, con el mismo criterio que los bloques. */
export type SaveExceptionResult =
  | { readonly status: "saved"; readonly exceptionId: string }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly error: PublicApiError };

/** Edición de un bloque propio: los mismos campos que al crearlo. */
export type UpdateBlockInput = SaveBlockInput & { readonly blockId: string };

/** Activa o desactiva un bloque propio sin borrar su historial. */
export type SetBlockActiveInput = { readonly blockId: string; readonly isActive: boolean };

/** Retira una excepción propia. */
export type RemoveExceptionInput = { readonly exceptionId: string };

/** Resultado de editar, desactivar o retirar: la mutación no devuelve datos. */
export type AvailabilityChangeResult =
  | { readonly status: "saved" }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly error: PublicApiError };

/**
 * Entrada del editor de espacios (TI2-04): campos del contrato del catálogo
 * sin identidad propia ni versión. El adaptador vigente asigna `id` y
 * `version`; el identificador opcional solo referencia qué espacio ficticio
 * se actualiza y nunca prueba propiedad ni autorización del cliente.
 */
export type SaveSpaceInput = Pick<
  Space,
  "campus" | "building" | "floor" | "room" | "accessConditions" | "arrivalInstructions"
> & {
  readonly id?: string;
};

/**
 * Lectura del catálogo de espacios: la edita el Administrador y la lee
 * cualquier cuenta vigente (`space:read`), como la agenda del Profesional.
 * La lectura trae solo salas vigentes; la escritura real del catálogo vive
 * en `saveSpace` y `setSpaceActive` contra `api.presentation.spaces`.
 */
export type ListSpacesResult =
  | { readonly status: "ok"; readonly spaces: ReadonlyArray<Space> }
  | { readonly status: "empty" }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly message: string };

/**
 * Guardado real de un espacio (TI2-148, TI2-169): crear sin `id` o actualizar
 * con `id` contra `api.presentation.spaces`. El éxito trae el espacio
 * persistido; el error público conserva código y mensaje, y la denegación
 * llega sin motivo.
 */
export type SaveSpaceResult =
  | { readonly status: "saved"; readonly space: Space }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly error: PublicApiError };

/**
 * Entrada de la vigencia de un espacio (TI2-169): retira o reactiva sin
 * borrar historial. Solo administración vigente.
 */
export type SetSpaceActiveInput = {
  readonly spaceId: string;
  readonly isActive: boolean;
};

/** Resultado de cambiar la vigencia: éxito tipado o error público compartido. */
export type SetSpaceActiveResult =
  | { readonly status: "saved"; readonly space: Space; readonly isActive: boolean }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly error: PublicApiError };

/** Ventana del editor derivada del contrato, sin duplicar su forma. */
export type EditorWindow = AvailabilityWindow;

/** Clase de excepción derivada del contrato, sin duplicar literales. */
export type EditorExceptionKind = AvailabilityExceptionKind;

/**
 * Atención leída por la agenda del Profesional (TI2-115); la misma lectura
 * sirve la vista propia del Estudiante (TI2-114).
 *
 * Proyección mínima derivada del contrato de atención, sin duplicar su
 * forma: campos de agenda más los que la propia vista necesita (fecha
 * original conservada y motivo de cancelación propios). No trae identidad
 * del estudiante: el Backend decide qué datos de acompañamiento aparecen y
 * nunca se filtran necesidades de acceso de terceros ni notas internas.
 *
 * TI2-163 suma el acompañamiento, para volver a buscar horarios al reagendar,
 * y la recepción y revisión de la justificación de una inasistencia. TI2-164
 * suma el profesional responsable, para buscar sus cupos al reagendar, y
 * `needsCoordination`: el Backend la marca cuando un cambio de sala o de
 * disponibilidad deja la atención fuera de lo publicado (TI2-156). Son
 * opcionales porque la vista minimizada del Practicante no los trae.
 */
export type AgendaAppointment = Pick<
  Appointment,
  | "id"
  | "status"
  | "modality"
  | "startAt"
  | "endAt"
  | "spaceId"
  | "originalStartAt"
  | "cancelReason"
  | "justificationExplanation"
  | "justificationSubmittedAt"
  | "justificationReview"
  | "justificationReviewExplanation"
  | "supportingDocumentReceived"
> & {
  readonly accompanimentId?: string;
  readonly professionalId?: string;
  readonly needsCoordination?: boolean;
};

/** Lista de las atenciones propias del rol vigente (Profesional en TI2-115, Estudiante en TI2-114); el Backend resuelve el rol. */
/**
 * Período de lectura de la agenda en fechas civiles `AAAA-MM-DD`, ambos
 * extremos incluidos. Sin período, el adaptador usa su ventana vigente.
 */
export type AgendaRange = { readonly from: string; readonly to: string };

/**
 * Lectura de la agenda. `loadingMore` marca una lista parcial (TI4-70): la
 * suscripción entrega la primera página apenas llega y agrega las siguientes.
 */
export type ListAppointmentsResult =
  | {
      readonly status: "ok";
      readonly appointments: ReadonlyArray<AgendaAppointment>;
      readonly loadingMore?: boolean;
    }
  | { readonly status: "empty" }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly message: string };

/** Lectura de una atención por identificador. Un id ajeno o desconocido es denegación genérica, sin filtrar existencia. */
export type AgendaAppointmentResult =
  | { readonly status: "ok"; readonly appointment: AgendaAppointment }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly message: string };

/**
 * Entrada del cambio de estado de una atención (TI2-115).
 *
 * El destino es un estado del contrato de dominio y la política de
 * transiciones vive ahí (`APPOINTMENT_TRANSITIONS`): este puerto no decide
 * transiciones ni autorización. El motivo viaja solo cuando el destino de
 * dominio lo exige (cancelación CERETI); el Backend lo exige de nuevo.
 */
export type ChangeAppointmentStatusInput = {
  readonly appointmentId: string;
  readonly to: AppointmentStatus;
  readonly reason?: string;
};

/**
 * Resultado del cambio de estado.
 *
 * `rejected` trae la causa canónica del dominio
 * (`APPOINTMENT_REJECTION_CAUSES`), `denied` la denegación del Backend y
 * `error` el error público compartido.
 */
/**
 * Resultado de cambiar el estado de una atención. El éxito se confirma con la
 * respuesta de la mutación (TI4-70): el detalle vigente llega por su
 * suscripción, así que una lectura posterior que falle no convierte el cambio
 * en error ni invita a registrarlo de nuevo.
 */
export type ChangeAppointmentStatusResult =
  | { readonly status: "changed" }
  | { readonly status: "rejected"; readonly cause: AppointmentRejectionCause }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly error: PublicApiError };

/** Cancela una suscripción reactiva del puerto. */
export type AgendaUnsubscribe = () => void;

/** Capacidades de agenda que implementa el adaptador vigente. */
export interface AgendaPort {
  findBookingProfessionals(accompanimentId: string): Promise<BookingProfessionalsResult>;
  /** Una página de cupos; sin `cursor` es la primera. */
  searchSlots(filter: SlotSearchFilter, cursor?: string): Promise<SlotSearchResult>;
  reserveSlot(input: ReserveSlotInput): Promise<ReserveSlotResult>;
  cancelReservation(input: CancelReservationInput): Promise<CancelReservationResult>;
  rescheduleAppointment(input: RescheduleAppointmentInput): Promise<RescheduleAppointmentResult>;
  submitAppointmentJustification(
    input: SubmitAppointmentJustificationInput,
  ): Promise<SubmitAppointmentJustificationResult>;
  reviewAppointmentJustification(
    input: ReviewAppointmentJustificationInput,
  ): Promise<ReviewAppointmentJustificationResult>;
  getOnlineAccess(appointmentId: string): Promise<OnlineAccessResult>;
  setOnlineAccessLink(input: SetOnlineAccessLinkInput): Promise<SetOnlineAccessLinkResult>;
  getAppointmentCalendarFile(appointmentId: string): Promise<AppointmentCalendarFileResult>;
  listAvailability(): Promise<ListAvailabilityResult>;
  saveBlock(input: SaveBlockInput): Promise<SaveBlockResult>;
  saveException(input: SaveExceptionInput): Promise<SaveExceptionResult>;
  updateBlock(input: UpdateBlockInput): Promise<AvailabilityChangeResult>;
  setBlockActive(input: SetBlockActiveInput): Promise<AvailabilityChangeResult>;
  removeException(input: RemoveExceptionInput): Promise<AvailabilityChangeResult>;
  listAppointments(range?: AgendaRange): Promise<ListAppointmentsResult>;
  getAppointment(appointmentId: string): Promise<AgendaAppointmentResult>;
  changeAppointmentStatus(
    input: ChangeAppointmentStatusInput,
  ): Promise<ChangeAppointmentStatusResult>;
  listSpaces(): Promise<ListSpacesResult>;
  saveSpace(input: SaveSpaceInput): Promise<SaveSpaceResult>;
  setSpaceActive(input: SetSpaceActiveInput): Promise<SetSpaceActiveResult>;
  /**
   * Suscripción opcional a la agenda. La implementa la API real para reflejar
   * cambios sin recargar la vista; el adaptador ficticio puede omitirla y las
   * páginas caen a la lectura puntual.
   */
  watchAppointments?(
    onChange: (result: ListAppointmentsResult) => void,
    range?: AgendaRange,
  ): AgendaUnsubscribe;
  /** Suscripción opcional al detalle de una atención. */
  watchAppointment?(
    appointmentId: string,
    onChange: (result: AgendaAppointmentResult) => void,
  ): AgendaUnsubscribe;
}
