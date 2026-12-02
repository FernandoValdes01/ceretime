import type { AccompanimentStatus } from "../../domain/accompaniments/accompaniment";
import type { AssignmentStatus } from "../../domain/accompaniments/practitioner_assignment";
import type { AppointmentView } from "../../domain/appointments/appointment";
import { isAppointmentProfessional } from "../../domain/appointments/participants";
import type { FollowUpView } from "../../domain/follow_up/follow_up";
import {
  appointmentCancellationTarget,
  canAddAppointmentToCalendar,
  canBookAppointment,
  canDownloadAppointmentCalendarFile,
  canChangeAccompanimentStatus,
  canCoordinateAppointment,
  canEditAvailability,
  canReadAvailability,
  canReadInternalNote,
  canManageSpaceCatalog,
  canReadSpaceCatalog,
  canRecordAppointmentAttendance,
  canRescheduleAppointment,
  canReviewAppointmentJustification,
  canSubmitAppointmentJustification,
  canUpdateAccompanimentNeeds,
  canUseAppointmentOnlineAccess,
  canWriteFollowUp,
  getAccompanimentView,
  getAppointmentView,
  getFollowUpView,
  isProfileActive,
  isProfessionalBookable,
  type AccompanimentView,
  type AccountStatus,
  type AgendaAuthorizationContext,
  type AppointmentCancellationTarget,
  type AppointmentChangeAuthorizationContext,
  type AuthorizationContext,
  type InstitutionalStatus,
  type Role,
} from "../../domain/authorization/permissions";
import {
  conflictError,
  errResult,
  okResult,
  UNAUTHORIZED_ERROR_CODE,
  UNAUTHORIZED_ERROR_MESSAGE,
  unauthorizedError,
  type ApiResult,
  type PublicApiError,
} from "../../domain/errors/api_error";
import type { PrivacyDataCategory } from "../../domain/privacy/privacy_controls";
import { guardPrivacyTreatment } from "../privacy/blocking";

/**
 * Caso de uso de autorización por alcance (S2, TI2-88).
 *
 * Capa de Aplicación: construye el contexto desde documentos ya recuperados
 * en Presentación y delega la decisión en Dominio. No acepta identificadores
 * del cliente como prueba: `callerUserId` siempre sale del perfil vinculado a
 * `ctx.auth.getUserIdentity().tokenIdentifier` en el servidor. La agenda
 * (TI2-86) arma el mismo contexto con las lecturas del puerto
 * `AuthorizationReader`.
 *
 * Módulo puro: trabaja con tipos y políticas sin importar Convex. La
 * autorización contextual queda acá; la traducción al borde Convex vive en
 * Presentación para que disponibilidad, espacios y atención no dependan de
 * autorización para adaptar sus respuestas.
 */

/** Mensaje genérico único para cualquier denegación, sin exponer el motivo. */
export const AUTHORIZATION_DENIED_MESSAGE = UNAUTHORIZED_ERROR_MESSAGE;

/** Código estable de acceso denegado del contrato público común (TI2-88). */
export const AUTHORIZATION_DENIED_CODE = UNAUTHORIZED_ERROR_CODE;

/**
 * Error público de acceso denegado, sin motivo ni existencia del recurso.
 *
 * Reutiliza el contrato común del dominio sin una segunda fábrica: es el
 * mismo `{code: "unauthorized", message: "No autorizado"}` de
 * `unauthorizedError()`.
 */
export function deniedPublicError(): PublicApiError {
  return unauthorizedError();
}

export type AuthorizableProfile = {
  readonly _id: string;
  readonly role: Role;
  readonly institutionalStatus: InstitutionalStatus;
  readonly accountStatus: AccountStatus;
};

export type AuthorizableAccompaniment = {
  readonly _id: string;
  readonly studentId: string;
};

export type AuthorizableAssignment = {
  readonly accompanimentId: string;
  readonly userId: string;
  readonly assignedRole: "professional" | "intern";
  readonly status: AssignmentStatus;
};

/**
 * Verdadero cuando alguna fila es una asignación activa de `userId` en el rol
 * pedido sobre este acompañamiento. El filtro se mantiene aunque el puerto ya
 * devuelva solo las vigentes de esa combinación: una fila de otro
 * acompañamiento, de otro usuario o revocada nunca autoriza.
 */
function hasActiveAssignment(
  assignments: ReadonlyArray<AuthorizableAssignment>,
  accompanimentId: string,
  userId: string,
  assignedRole: AuthorizableAssignment["assignedRole"],
): boolean {
  return assignments.some(
    (assignment) =>
      assignment.accompanimentId === accompanimentId &&
      assignment.userId === userId &&
      assignment.assignedRole === assignedRole &&
      assignment.status === "active",
  );
}

export function buildAuthorizationContext(input: {
  readonly profile: AuthorizableProfile;
  readonly accompaniment: AuthorizableAccompaniment;
  readonly assignments: ReadonlyArray<AuthorizableAssignment>;
}): AuthorizationContext {
  const callerId = input.profile._id;
  const accompanimentId = input.accompaniment._id;
  return {
    role: input.profile.role,
    institutionalStatus: input.profile.institutionalStatus,
    accountStatus: input.profile.accountStatus,
    isOwner: input.accompaniment.studentId === callerId,
    hasActiveProfessionalAssignment: hasActiveAssignment(
      input.assignments,
      accompanimentId,
      callerId,
      "professional",
    ),
    hasActiveInternAssignment: hasActiveAssignment(
      input.assignments,
      accompanimentId,
      callerId,
      "intern",
    ),
  };
}

/** Vista permitida o `null` cuando se deniega. */
export function authorizeAccompanimentRead(input: {
  readonly profile: AuthorizableProfile;
  readonly accompaniment: AuthorizableAccompaniment;
  readonly assignments: ReadonlyArray<AuthorizableAssignment>;
}): AccompanimentView | null {
  return getAccompanimentView(buildAuthorizationContext(input));
}

/** Verdadero solo cuando el perfil puede leer notas internas. */
export function authorizeInternalNoteRead(input: {
  readonly profile: AuthorizableProfile;
  readonly accompaniment: AuthorizableAccompaniment;
  readonly assignments: ReadonlyArray<AuthorizableAssignment>;
}): boolean {
  return canReadInternalNote(buildAuthorizationContext(input));
}

/**
 * Alcance de listado según el rol, para que Presentación solo adapte.
 * Estudiante lista lo propio, Profesional y Practicante lo asignado en su
 * rol, y Administrador no lista nada (sin acceso general).
 */
export type ListingScope =
  | { readonly kind: "owned" }
  | { readonly kind: "assigned"; readonly assignedRole: "professional" | "intern" }
  | { readonly kind: "denied" };

export function listingScopeForRole(role: Role): ListingScope {
  switch (role) {
    case "student":
      return { kind: "owned" };
    case "professional":
      return { kind: "assigned", assignedRole: "professional" };
    case "intern":
      return { kind: "assigned", assignedRole: "intern" };
    case "admin":
      return { kind: "denied" };
  }
}

/** Acompañamiento con su estado, para las operaciones de agenda (TI2-86). */
export type AuthorizableAgendaAccompaniment = AuthorizableAccompaniment & {
  readonly status: AccompanimentStatus;
};

/**
 * Puerto de las lecturas que necesita la autorización de agenda (TI2-86).
 *
 * Infraestructura lo cumple con `authorizationReader(ctx)`; los casos de uso
 * de disponibilidad y reserva lo reciben por parámetro, así que se prueban
 * con un doble sin esperar los repositorios de agenda. Cada llamada vuelve a
 * leer las asignaciones vigentes: una revocación corta el acceso en la
 * operación siguiente. La reserva usa `getProfileById` para revalidar al
 * Profesional elegido, no solo al usuario que llama.
 */
export interface AuthorizationReader {
  findProfileByTokenIdentifier(tokenIdentifier: string): Promise<AuthorizableProfile | null>;
  getProfileById(userId: string): Promise<AuthorizableProfile | null>;
  getAccompaniment(accompanimentId: string): Promise<AuthorizableAgendaAccompaniment | null>;
  findActiveAssignments(
    accompanimentId: string,
    userId: string,
  ): Promise<ReadonlyArray<AuthorizableAssignment>>;
  /**
   * Bloqueos vigentes del titular (TI2-168). Opcional para no romper los dobles
   * de las pruebas que no ejercen privacidad; cuando está ausente no hay
   * bloqueos. Producción lo provee con el repositorio de `privacyBlocks`.
   */
  listActivePrivacyBlocks?(
    subjectId: string,
    now: number,
  ): Promise<readonly import("../privacy/blocking").ActivePrivacyBlockForGuard[]>;
}

/**
 * Autorización concedida. `callerId` es el perfil vinculado a la identidad
 * del servidor: el caso de uso lo usa como actor y nunca toma un `userId`
 * del cliente.
 */
export type AgendaGrant = { readonly callerId: string };

/** Lectura de atenciones concedida, con la vista que corresponde al rol. */
export type AppointmentReadGrant = AgendaGrant & { readonly view: AppointmentView };

/** Lectura de seguimiento concedida, con la vista que corresponde al rol. */
export type FollowUpReadGrant = AgendaGrant & { readonly view: FollowUpView };

/**
 * Atención concreta que se quiere cambiar. `_id`, `studentId` y
 * `professionalId` salen de la fila leída en el servidor, nunca del cliente:
 * son la pertenencia que la autorización contextual revalida.
 */
export type AuthorizableAppointment = {
  readonly _id: string;
  readonly accompanimentId: string;
  readonly studentId: string;
  readonly professionalId: string;
};

/** Rol efectivo del actor en el cambio: decide el destino de la cancelación. */
export type AppointmentChangeActor = "student" | "professional";

/** Cambio concedido: el actor sale siempre de la sesión del servidor. */
export type AppointmentChangeGrant = AgendaGrant & {
  readonly actor: AppointmentChangeActor;
};

/** Cancelación concedida, con el estado destino que corresponde al actor. */
export type AppointmentCancellationGrant = AppointmentChangeGrant & {
  readonly target: AppointmentCancellationTarget;
};

/** Cambio de una atención concreta: identidad de sesión más la fila leída. */
export type AppointmentChangeRequest = {
  readonly tokenIdentifier: string | null;
  readonly appointment: AuthorizableAppointment;
  readonly privacyCategory?: PrivacyDataCategory;
  readonly now?: () => number;
};

/**
 * `tokenIdentifier` sale de `ctx.auth.getUserIdentity()` en el servidor, o es
 * `null` sin sesión.
 */
export type AgendaRequest = {
  readonly tokenIdentifier: string | null;
  readonly accompanimentId: string;
  /**
   * Categoría de datos que se quiere tratar (TI2-168). La pasan las cuatro
   * vías: consultas y cambios sobre `appointments`, avisos sobre
   * `notifications` y exportaciones sobre `calendar`. Sin categoría, el
   * guardia no se aplica (comportamiento previo).
   */
  readonly privacyCategory?: PrivacyDataCategory;
  readonly now?: () => number;
};

function denied<T>(): ApiResult<T> {
  return errResult(deniedPublicError());
}

async function findCaller(
  reader: AuthorizationReader,
  tokenIdentifier: string | null,
): Promise<AuthorizableProfile | null> {
  return tokenIdentifier === null
    ? null
    : await reader.findProfileByTokenIdentifier(tokenIdentifier);
}

/**
 * Único cableo del guardia en las autorizaciones de agenda (TI2-168).
 *
 * La categoría la fija quien llama; el titular y el tratamiento salen del
 * contexto leído. Sin categoría o sin lector de bloqueos se mantiene el
 * comportamiento previo, como en los dobles de las pruebas.
 */
async function isTreatmentBlocked(
  reader: AuthorizationReader,
  request: { readonly privacyCategory?: PrivacyDataCategory; readonly now?: () => number },
  studentId: string,
  treatment: "query" | "change",
): Promise<boolean> {
  if (request.privacyCategory === undefined || reader.listActivePrivacyBlocks === undefined) {
    return false;
  }
  const now = request.now === undefined ? Date.now() : request.now();
  const decision = await guardPrivacyTreatment(
    {
      blocks: {
        listActiveBlocksForSubject: (subjectId: string, at: number) =>
          reader.listActivePrivacyBlocks!(subjectId, at),
      },
      now: () => now,
    },
    { subjectId: studentId, category: request.privacyCategory, treatment },
  );
  return decision.status === "blocked";
}

/**
 * Contexto de agenda, o `null` sin identidad, perfil o acompañamiento. Que
 * falte cualquiera se deniega igual que un acompañamiento ajeno.
 */
async function loadAgendaContext(
  reader: AuthorizationReader,
  request: AgendaRequest,
): Promise<{
  readonly callerId: string;
  readonly studentId: string;
  readonly context: AgendaAuthorizationContext;
} | null> {
  const profile = await findCaller(reader, request.tokenIdentifier);
  if (profile === null) return null;
  const accompaniment = await reader.getAccompaniment(request.accompanimentId);
  if (accompaniment === null) return null;
  const assignments = await reader.findActiveAssignments(accompaniment._id, profile._id);
  if (await isTreatmentBlocked(reader, request, accompaniment.studentId, "query")) return null;
  return {
    callerId: profile._id,
    studentId: accompaniment.studentId,
    context: {
      ...buildAuthorizationContext({ profile, accompaniment, assignments }),
      accompanimentStatus: accompaniment.status,
    },
  };
}

/** Cambio de estado concedido, con el estado vigente leído en el servidor. */
export type AccompanimentStatusGrant = AgendaGrant & {
  readonly status: AccompanimentStatus;
};

/**
 * Pausar, reactivar o cerrar un acompañamiento (TI2-152): solo el Profesional
 * vigente con asignación activa. Entrega el estado leído en el servidor para
 * que el caso de uso aplique la política sin confiar en el cliente.
 */
export async function authorizeAccompanimentStatusChange(
  reader: AuthorizationReader,
  request: AgendaRequest,
): Promise<ApiResult<AccompanimentStatusGrant>> {
  const loaded = await loadAgendaContext(reader, request);
  if (loaded === null || !canChangeAccompanimentStatus(loaded.context)) return denied();
  return okResult({ callerId: loaded.callerId, status: loaded.context.accompanimentStatus });
}

/**
 * Actualizar necesidades de acceso (TI2-156): solo el Estudiante dueño con
 * cuenta vigente, sobre un acompañamiento activo o en pausa. El dueño de un
 * acompañamiento cerrado recibe `conflict`; quien no es dueño recibe
 * `unauthorized` aunque esté cerrado, para no revelar cerrados ajenos.
 */
export async function authorizeAccompanimentNeedsUpdate(
  reader: AuthorizationReader,
  request: AgendaRequest,
): Promise<ApiResult<AgendaGrant>> {
  const loaded = await loadAgendaContext(reader, request);
  if (loaded === null) return denied();
  if (!isProfileActive(loaded.context)) return denied();
  if (!loaded.context.isOwner) return denied();
  if (loaded.context.accompanimentStatus === "closed") {
    return errResult(conflictError());
  }
  if (!canUpdateAccompanimentNeeds(loaded.context)) return denied();
  return okResult({ callerId: loaded.callerId });
}

/**
 * Edición de bloques y excepciones. `professionalId` es el dueño de la
 * disponibilidad que se quiere editar, no la identidad: se compara con el
 * perfil del servidor y solo coincide cuando el Profesional edita lo suyo.
 *
 * Nunca sale del cliente. Al editar un bloque o una excepción existente es
 * el `professionalId` guardado en esa fila, leído en el servidor. Al crear no
 * hay fila: se pasa `null` y el dueño de lo creado es `auth.data.callerId`.
 * Un `professionalId` del cliente junto con un `blockId` también del cliente
 * autorizaría editar la disponibilidad de otro.
 */
export async function authorizeAvailabilityEdit(
  reader: AuthorizationReader,
  request: { readonly tokenIdentifier: string | null; readonly professionalId: string | null },
): Promise<ApiResult<AgendaGrant>> {
  const profile = await findCaller(reader, request.tokenIdentifier);
  if (
    profile === null ||
    !canEditAvailability({
      role: profile.role,
      institutionalStatus: profile.institutionalStatus,
      accountStatus: profile.accountStatus,
      isAvailabilityOwner:
        request.professionalId === null || profile._id === request.professionalId,
    })
  ) {
    return denied();
  }
  return okResult({ callerId: profile._id });
}

/** Consulta de cupos para un acompañamiento activo. */
export async function authorizeAvailabilityRead(
  reader: AuthorizationReader,
  request: AgendaRequest,
): Promise<ApiResult<AgendaGrant>> {
  const loaded = await loadAgendaContext(reader, request);
  if (loaded === null || !canReadAvailability(loaded.context)) return denied();
  return okResult({ callerId: loaded.callerId });
}

/** Lectura de las atenciones del acompañamiento, con la vista del rol. */
export async function authorizeAppointmentRead(
  reader: AuthorizationReader,
  request: AgendaRequest,
): Promise<ApiResult<AppointmentReadGrant>> {
  const loaded = await loadAgendaContext(reader, request);
  const view = loaded === null ? null : getAppointmentView(loaded.context);
  if (loaded === null || view === null) return denied();
  return okResult({ callerId: loaded.callerId, view });
}

/** Lectura del seguimiento del acompañamiento, con la vista del rol. */
export async function authorizeFollowUpRead(
  reader: AuthorizationReader,
  request: AgendaRequest,
): Promise<ApiResult<FollowUpReadGrant>> {
  const loaded = await loadAgendaContext(reader, request);
  const view = loaded === null ? null : getFollowUpView(loaded.context);
  if (loaded === null || view === null) return denied();
  return okResult({ callerId: loaded.callerId, view });
}

/** Registro de seguimiento en un acompañamiento activo. */
export async function authorizeFollowUpWrite(
  reader: AuthorizationReader,
  request: AgendaRequest,
): Promise<ApiResult<AgendaGrant>> {
  const loaded = await loadAgendaContext(reader, request);
  if (loaded === null || !canWriteFollowUp(loaded.context)) return denied();
  return okResult({ callerId: loaded.callerId });
}

/**
 * Reserva concedida: quién reserva y para qué Estudiante. `studentId` sale del
 * acompañamiento leído en el servidor, así el Profesional que coordina nunca
 * elige al Estudiante desde el cliente.
 */
export type AppointmentBookGrant = AgendaGrant & {
  readonly actor: AppointmentChangeActor;
  readonly studentId: string;
};

/**
 * Reserva de un cupo en el acompañamiento: el Estudiante dueño reserva lo
 * suyo (RF-15) y el Profesional asignado coordina en su nombre (RF-16,
 * TI2-142). Ambos exigen un acompañamiento activo.
 */
export async function authorizeAppointmentBook(
  reader: AuthorizationReader,
  request: AgendaRequest,
): Promise<ApiResult<AppointmentBookGrant>> {
  const loaded = await loadAgendaContext(reader, request);
  if (loaded === null) return denied();
  const actor: AppointmentChangeActor | null = canBookAppointment(loaded.context)
    ? "student"
    : canCoordinateAppointment(loaded.context)
      ? "professional"
      : null;
  if (actor === null) return denied();
  return okResult({ callerId: loaded.callerId, actor, studentId: loaded.studentId });
}

/**
 * Verdadero cuando el Profesional buscado o elegido puede atender este
 * acompañamiento: rol profesional, cuenta habilitada y vigente y asignación
 * activa como profesional. La usan la búsqueda (TI2-111), la reserva (TI2-98)
 * y el reagendamiento (TI2-109), así la búsqueda no ofrece cupos que la
 * reserva rechazaría ni expone la agenda de quien no atiende el
 * acompañamiento. No autoriza al actor: cada llamador traduce `false` a
 * `no_availability`.
 */
export async function isBookableProfessional(
  reader: AuthorizationReader,
  request: { readonly accompanimentId: string; readonly professionalId: string },
): Promise<boolean> {
  const [profile, assignments] = await Promise.all([
    reader.getProfileById(request.professionalId),
    reader.findActiveAssignments(request.accompanimentId, request.professionalId),
  ]);
  return (
    profile !== null &&
    isProfessionalBookable({
      role: profile.role,
      institutionalStatus: profile.institutionalStatus,
      accountStatus: profile.accountStatus,
      hasActiveProfessionalAssignment: hasActiveAssignment(
        assignments,
        request.accompanimentId,
        profile._id,
        "professional",
      ),
    })
  );
}

/**
 * Contexto de cambio de una atención concreta. La fila leída en el servidor
 * aporta la pertenencia: el Estudiante solo opera su propia atención y el
 * Profesional solo la que tiene asignada. Un acompañamiento inexistente,
 * una atención de otro acompañamiento o una identidad sin perfil se deniegan
 * igual, sin revelar cuál faltó.
 */
async function loadAppointmentChangeContext(
  reader: AuthorizationReader,
  request: AppointmentChangeRequest,
): Promise<{
  readonly callerId: string;
  readonly context: AppointmentChangeAuthorizationContext;
} | null> {
  const profile = await findCaller(reader, request.tokenIdentifier);
  if (profile === null) return null;
  const accompaniment = await reader.getAccompaniment(request.appointment.accompanimentId);
  if (accompaniment === null) return null;
  if (request.appointment.accompanimentId !== accompaniment._id) return null;
  const assignments = await reader.findActiveAssignments(accompaniment._id, profile._id);
  if (await isTreatmentBlocked(reader, request, accompaniment.studentId, "change")) return null;
  const base = buildAuthorizationContext({ profile, accompaniment, assignments });
  return {
    callerId: profile._id,
    context: {
      ...base,
      accompanimentStatus: accompaniment.status,
      isAppointmentStudent:
        request.appointment.studentId === profile._id &&
        accompaniment.studentId === request.appointment.studentId,
      isAppointmentProfessional: request.appointment.professionalId === profile._id,
    },
  };
}

/** Verdadero solo para los roles que pueden cambiar una atención. */
function appointmentChangeActorForRole(role: Role): AppointmentChangeActor | null {
  switch (role) {
    case "student":
      return "student";
    case "professional":
      return "professional";
    case "intern":
    case "admin":
      return null;
  }
}

/**
 * Cancelación de una atención: Estudiante dueño o Profesional que la tiene a
 * su cargo, con acompañamiento activo. El destino (`cancelled_by_student` o
 * `cancelled_by_cereti`) lo decide el rol, no el cliente.
 */
export async function authorizeAppointmentCancel(
  reader: AuthorizationReader,
  request: AppointmentChangeRequest,
): Promise<ApiResult<AppointmentCancellationGrant>> {
  const loaded = await loadAppointmentChangeContext(reader, request);
  if (loaded === null) return denied();
  const target = appointmentCancellationTarget(loaded.context);
  const actor = appointmentChangeActorForRole(loaded.context.role);
  if (target === null || actor === null) return denied();
  return okResult({ callerId: loaded.callerId, actor, target });
}

/** Reagendamiento de una atención, con la misma pertenencia y vigencia. */
export async function authorizeAppointmentReschedule(
  reader: AuthorizationReader,
  request: AppointmentChangeRequest,
): Promise<ApiResult<AppointmentChangeGrant>> {
  const loaded = await loadAppointmentChangeContext(reader, request);
  if (loaded === null || !canRescheduleAppointment(loaded.context)) return denied();
  const actor = appointmentChangeActorForRole(loaded.context.role);
  if (actor === null) return denied();
  return okResult({ callerId: loaded.callerId, actor });
}

/**
 * Registro de realización o inasistencia (TI2-110): solo el Profesional
 * asignado que tiene la atención a su cargo. La identidad y la pertenencia
 * salen de la sesión y de la fila leída en el servidor, nunca de la entrada
 * del cliente; Estudiante, Practicante y Administrador se deniegan igual.
 */
export async function authorizeAppointmentAttendance(
  reader: AuthorizationReader,
  request: AppointmentChangeRequest,
): Promise<ApiResult<AgendaGrant>> {
  const loaded = await loadAppointmentChangeContext(reader, request);
  if (loaded === null || !canRecordAppointmentAttendance(loaded.context)) return denied();
  return okResult({ callerId: loaded.callerId });
}

/**
 * Evento de calendario de una atención (TI2-122): solo el Estudiante dueño de
 * la atención, con acompañamiento activo. La fila leída en el servidor aporta
 * la pertenencia y el consentimiento de Google Calendar se resuelve aparte.
 */
export async function authorizeAppointmentCalendar(
  reader: AuthorizationReader,
  request: AppointmentChangeRequest,
): Promise<ApiResult<AgendaGrant>> {
  const loaded = await loadAppointmentChangeContext(reader, request);
  if (loaded === null || !canAddAppointmentToCalendar(loaded.context)) return denied();
  return okResult({ callerId: loaded.callerId });
}

/**
 * Atención con todos sus profesionales: el responsable de la fila y los
 * adicionales leídos de `appointmentProfessionals` (TI2-142).
 */
export type AuthorizableAppointmentWithParticipants = AuthorizableAppointment & {
  readonly additionalProfessionalIds: readonly string[];
};

/** Atención con participantes que se autoriza para un participante concreto. */
type ParticipantAppointmentRequest = {
  readonly tokenIdentifier: string | null;
  readonly appointment: AuthorizableAppointmentWithParticipants;
  readonly privacyCategory?: PrivacyDataCategory;
  readonly now?: () => number;
};

/**
 * Acceso en línea de una atención (TI2-142): el Estudiante dueño o cualquiera
 * de sus profesionales, responsable o adicional, con perfil vigente, asignación
 * activa si es Profesional y acompañamiento activo. Es más amplio que un cambio
 * de la atención, que solo admite al responsable.
 */
export async function authorizeAppointmentOnlineAccess(
  reader: AuthorizationReader,
  request: ParticipantAppointmentRequest,
): Promise<ApiResult<AppointmentChangeGrant>> {
  const loaded = await loadParticipantAppointmentContext(reader, request, "query");
  if (loaded === null) return denied();
  const actor = appointmentChangeActorForRole(loaded.context.role);
  if (actor === null || !canUseAppointmentOnlineAccess(loaded.context)) return denied();
  return okResult({ callerId: loaded.callerId, actor });
}

/**
 * Archivo `.ics` de una atención: el Estudiante dueño o cualquiera de sus
 * profesionales con asignación activa (ver
 * `canDownloadAppointmentCalendarFile`). Conserva el bloqueo de privacidad de
 * la categoría de calendario que ya aplicaba al Estudiante.
 */
export async function authorizeAppointmentCalendarFile(
  reader: AuthorizationReader,
  request: ParticipantAppointmentRequest,
): Promise<ApiResult<AgendaGrant>> {
  const loaded = await loadParticipantAppointmentContext(reader, request, "change");
  if (loaded === null || !canDownloadAppointmentCalendarFile(loaded.context)) return denied();
  return okResult({ callerId: loaded.callerId });
}

/**
 * Contexto de una atención que cuenta como profesional a cualquiera de sus
 * participantes, no solo al responsable. `null` sin perfil, con un
 * acompañamiento que no coincide o con el tratamiento bloqueado.
 */
async function loadParticipantAppointmentContext(
  reader: AuthorizationReader,
  request: ParticipantAppointmentRequest,
  treatment: "query" | "change",
): Promise<{
  readonly callerId: string;
  readonly context: AppointmentChangeAuthorizationContext;
} | null> {
  const profile = await findCaller(reader, request.tokenIdentifier);
  if (profile === null) return null;
  const accompaniment = await reader.getAccompaniment(request.appointment.accompanimentId);
  if (accompaniment === null || accompaniment._id !== request.appointment.accompanimentId) {
    return null;
  }
  if (await isTreatmentBlocked(reader, request, accompaniment.studentId, treatment)) return null;
  const assignments = await reader.findActiveAssignments(accompaniment._id, profile._id);
  return {
    callerId: profile._id,
    context: {
      ...buildAuthorizationContext({ profile, accompaniment, assignments }),
      accompanimentStatus: accompaniment.status,
      isAppointmentStudent:
        request.appointment.studentId === profile._id &&
        accompaniment.studentId === request.appointment.studentId,
      isAppointmentProfessional: isAppointmentProfessional(profile._id, request.appointment),
    },
  };
}

/**
 * Entrega de explicación e inasistencia (TI2-119): solo el Estudiante dueño
 * de la atención.
 */
export async function authorizeAppointmentJustificationSubmit(
  reader: AuthorizationReader,
  request: AppointmentChangeRequest,
): Promise<ApiResult<AgendaGrant>> {
  const loaded = await loadAppointmentChangeContext(reader, request);
  if (loaded === null || !canSubmitAppointmentJustification(loaded.context)) return denied();
  return okResult({ callerId: loaded.callerId });
}

/**
 * Revisión de la justificación de inasistencia (TI2-119): solo el Profesional
 * asignado que tiene la atención a su cargo.
 */
export async function authorizeAppointmentJustificationReview(
  reader: AuthorizationReader,
  request: AppointmentChangeRequest,
): Promise<ApiResult<AgendaGrant>> {
  const loaded = await loadAppointmentChangeContext(reader, request);
  if (loaded === null || !canReviewAppointmentJustification(loaded.context)) return denied();
  return okResult({ callerId: loaded.callerId });
}

/** Lectura del catálogo de espacios: basta una cuenta vigente de cualquier rol. */
export async function authorizeSpaceCatalogRead(
  reader: AuthorizationReader,
  request: { readonly tokenIdentifier: string | null },
): Promise<ApiResult<AgendaGrant>> {
  const profile = await findCaller(reader, request.tokenIdentifier);
  if (profile === null || !canReadSpaceCatalog(profile)) return denied();
  return okResult({ callerId: profile._id });
}

/**
 * Gestión del catálogo de espacios (TI2-148): solo el Administrador con
 * cuenta habilitada y vigente. Toda denegación responde el mismo error
 * genérico, sin exponer el motivo ni la existencia del recurso.
 */
export async function authorizeSpaceCatalogManage(
  reader: AuthorizationReader,
  request: { readonly tokenIdentifier: string | null },
): Promise<ApiResult<AgendaGrant>> {
  const profile = await findCaller(reader, request.tokenIdentifier);
  if (profile === null || !canManageSpaceCatalog(profile)) return denied();
  return okResult({ callerId: profile._id });
}
