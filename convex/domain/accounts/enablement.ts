import {
  getInstitutionalPopulation,
  isInstitutionalEmail,
  normalizeEmail,
} from "../auth/institutional_domain";
import type { AccountStatus, InstitutionalStatus, Role } from "../identity/roles";

/**
 * Dominio puro de habilitación institucional de Practicantes (TI2-11).
 *
 * No importa Convex, React ni variables de entorno: se prueba sin backend.
 * La habilitación de la cuenta y la asignación de un acompañamiento son
 * decisiones distintas (CONTEXT.md): habilitar no concede acceso a ningún
 * acompañamiento, solo deja la cuenta en condiciones de operar.
 *
 * Los literales de rol y estado viven una sola vez en
 * `convex/domain/identity/roles` (TI2-8): estos alias conservan los nombres
 * de TI2-11 sin duplicar la definición.
 */

export type EnablementRole = Role;

export type EnablementInstitutionalStatus = InstitutionalStatus;

export type EnablementAccountStatus = AccountStatus;

export type EnablementCaller = {
  readonly role: EnablementRole;
  readonly institutionalStatus: EnablementInstitutionalStatus;
  readonly accountStatus: EnablementAccountStatus;
};

export type EnablementTarget = {
  readonly role: EnablementRole;
  readonly email: string;
  readonly institutionalStatus: EnablementInstitutionalStatus;
  readonly accountStatus: EnablementAccountStatus;
};

export type EnablementRejectionReason =
  | "caller-not-admin"
  | "caller-not-professional"
  | "caller-not-authorized"
  | "caller-not-active"
  | "target-not-intern"
  | "target-not-staff"
  | "target-not-professional"
  | "target-email-not-institutional"
  | "target-email-not-test"
  | "target-account-not-active"
  | "target-not-pending"
  | "target-not-enabled"
  | "target-already-enabled";

export type EnablementCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: EnablementRejectionReason };

/** Verdadero solo cuando el actor es Administrador con cuenta vigente. */
export function canEnableAsAdmin(caller: EnablementCaller): boolean {
  return (
    caller.role === "admin" &&
    caller.institutionalStatus === "enabled" &&
    caller.accountStatus === "active"
  );
}

/** Verdadero solo cuando el actor es Profesional con cuenta habilitada y vigente (TI2-140). */
export function canEnableAsProfessional(caller: EnablementCaller): boolean {
  return (
    caller.role === "professional" &&
    caller.institutionalStatus === "enabled" &&
    caller.accountStatus === "active"
  );
}

/**
 * Actor que habilita cuentas (TI2-140).
 *
 * Igual que el llamante, más el correo: distingue al profesional de personal
 * (`@uct.cl`), único que puede habilitar junto al administrador, de la cuenta
 * de prueba (`@alu.uct.cl`), que jamás habilita a nadie (RN-25).
 */
export type AccountEnabler = {
  readonly role: EnablementRole;
  readonly email: string;
  readonly institutionalStatus: EnablementInstitutionalStatus;
  readonly accountStatus: EnablementAccountStatus;
};

/**
 * Verdadero cuando el actor es profesional de personal con cuenta habilitada
 * y vigente (TI2-140, RN-25). Única fuente para decidir si un profesional
 * habilita, concede, modifica o retira: la cuenta de prueba queda fuera.
 */
export function isPersonalProfessionalActive(caller: AccountEnabler): boolean {
  return canEnableAsProfessional(caller) && getInstitutionalPopulation(caller.email) === "personal";
}

/** Rechazo del actor que habilita, o `null` cuando puede habilitar (TI2-140). */
function staffEnablerRejection(caller: AccountEnabler): EnablementRejectionReason | null {
  if (caller.role !== "admin" && caller.role !== "professional") {
    return "caller-not-authorized";
  }
  if (caller.institutionalStatus !== "enabled" || caller.accountStatus !== "active") {
    return "caller-not-active";
  }
  if (caller.role === "professional" && getInstitutionalPopulation(caller.email) !== "personal") {
    return "caller-not-authorized";
  }
  return null;
}

/**
 * Valida que el objetivo pueda transitar de `pending` a `enabled`.
 *
 * Solo el rol `intern` se habilita por esta vía: ningún otro rol cambia por
 * aquí y esta operación jamás cambia el rol, por lo que no existe
 * auto-escalamiento a Administrador. El correo debe ser institucional y la
 * cuenta debe estar vigente (`active`); una cuenta ya habilitada se rechaza
 * para no sobrescribir la auditoría original.
 */
export function validateEnablementTarget(target: EnablementTarget): EnablementCheck {
  if (target.role !== "intern") return { ok: false, reason: "target-not-intern" };
  if (!isInstitutionalEmail(normalizeEmail(target.email))) {
    return { ok: false, reason: "target-email-not-institutional" };
  }
  if (target.accountStatus !== "active") {
    return { ok: false, reason: "target-account-not-active" };
  }
  if (target.institutionalStatus === "enabled") {
    return { ok: false, reason: "target-already-enabled" };
  }
  if (target.institutionalStatus !== "pending") {
    return { ok: false, reason: "target-not-pending" };
  }
  return { ok: true };
}

/**
 * Decisión completa de habilitación: actor y objetivo.
 *
 * El orden revela primero la falta de permiso del actor, sin distinguir
 * el estado del objetivo ante quien no administra.
 */
export function checkEnablement(input: {
  readonly caller: EnablementCaller;
  readonly target: EnablementTarget;
}): EnablementCheck {
  if (input.caller.role !== "admin") return { ok: false, reason: "caller-not-admin" };
  if (input.caller.institutionalStatus !== "enabled" || input.caller.accountStatus !== "active") {
    return { ok: false, reason: "caller-not-active" };
  }
  return validateEnablementTarget(input.target);
}

/**
 * Decisión de habilitación de practicante (TI2-140, RF-39).
 *
 * El administrador vigente o el profesional de personal con cuenta habilitada
 * y vigente habilita cuentas de practicante pendientes; la cuenta de prueba
 * jamás habilita. Habilitar no concede acompañamientos, solo deja la cuenta
 * en condiciones de operar y la asignación posterior la realiza el
 * profesional autorizado sobre el acompañamiento. El orden revela primero la
 * falta de permiso del llamante.
 */
export function checkInternEnablement(input: {
  readonly caller: AccountEnabler;
  readonly target: EnablementTarget;
}): EnablementCheck {
  const rejection = staffEnablerRejection(input.caller);
  if (rejection !== null) return { ok: false, reason: rejection };
  return validateEnablementTarget(input.target);
}

/** Objetivo cuenta de prueba: profesional con correo estudiantil (TI2-140, RF-38/RN-25). */
export type TestProfessionalTarget = {
  readonly role: Role;
  readonly email: string;
  readonly institutionalStatus: EnablementInstitutionalStatus;
  readonly accountStatus: EnablementAccountStatus;
};

/**
 * Verdadero cuando la cuenta es de prueba: rol profesional con correo
 * estudiantil (RN-25, TI2-140). Única fuente: la usan
 * `validateTestProfessionalTarget`, los casos de uso de acompañamientos y el
 * flujo de solicitudes, para que la prueba jamás habilite, conceda ni opere
 * solicitudes.
 */
export function isTestProfessional(target: {
  readonly role: EnablementRole;
  readonly email: string;
}): boolean {
  return (
    target.role === "professional" && getInstitutionalPopulation(target.email) === "estudiante"
  );
}

/**
 * Valida que el objetivo pueda operar como profesional de prueba (TI2-140).
 *
 * Exige rol profesional con correo `@alu.uct.cl` (población estudiante), cuenta
 * vigente y estado pendiente o deshabilitado (primera habilitación o
 * rehabilitación). Rechaza la cuenta ya habilitada para no sobrescribir la
 * auditoría. Nunca cambia el rol: un `@alu.uct.cl` solo actúa dentro de
 * acompañamientos explícitamente asignados y auditados (RN-25/RD-11).
 */
export function validateTestProfessionalTarget(target: TestProfessionalTarget): EnablementCheck {
  if (!isTestProfessional(target)) {
    return target.role !== "professional"
      ? { ok: false, reason: "target-not-professional" }
      : { ok: false, reason: "target-email-not-test" };
  }
  if (!isInstitutionalEmail(normalizeEmail(target.email))) {
    return { ok: false, reason: "target-email-not-institutional" };
  }
  if (target.accountStatus !== "active") {
    return { ok: false, reason: "target-account-not-active" };
  }
  if (target.institutionalStatus === "enabled") {
    return { ok: false, reason: "target-already-enabled" };
  }
  return { ok: true };
}

/**
 * Decisión de habilitación de cuenta de prueba (TI2-140, RF-38).
 *
 * El administrador vigente o el profesional de personal con cuenta habilitada
 * habilita al profesional de prueba; la cuenta de prueba jamás habilita a
 * otra. El orden revela primero la falta de permiso del actor, sin distinguir
 * el estado del objetivo ante quien no administra. Habilitar no concede
 * acompañamientos: el alcance se asigna después por acompañamiento explícito
 * y auditado.
 */
export function checkTestProfessionalEnablement(input: {
  readonly caller: AccountEnabler;
  readonly target: TestProfessionalTarget;
}): EnablementCheck {
  const rejection = staffEnablerRejection(input.caller);
  if (rejection !== null) return { ok: false, reason: rejection };
  return validateTestProfessionalTarget(input.target);
}

/** Objetivo profesional o administrativo de TI2-137. */
export type StaffEnablementTarget = {
  readonly role: Role;
  readonly email: string;
  readonly institutionalStatus: EnablementInstitutionalStatus;
  readonly accountStatus: EnablementAccountStatus;
};

/**
 * Valida que el objetivo profesional o administrativo pueda transitar a
 * `enabled` (TI2-137).
 *
 * Acepta `pending` (primera habilitación) o `disabled` (rehabilitación tras
 * una revocación, que registra nuevo actor y fecha); rechaza la cuenta ya
 * habilitada. Profesional y administrador exigen correo de personal
 * (`@uct.cl`): un Profesional `@alu.uct.cl` solo opera como cuenta de prueba
 * con alcance por acompañamiento (RN-25/RD-11) y se habilita en TI2-140, no
 * en esta vía general. La cuenta debe estar vigente (`active`) y el rol no
 * cambia jamás. El practicante no entra por esta vía: lo habilita el flujo
 * de TI2-140.
 */
export function validateStaffEnablementTarget(target: StaffEnablementTarget): EnablementCheck {
  if (target.role !== "professional" && target.role !== "admin") {
    return { ok: false, reason: "target-not-staff" };
  }
  if (getInstitutionalPopulation(target.email) !== "personal") {
    return { ok: false, reason: "target-email-not-institutional" };
  }
  if (target.accountStatus !== "active") {
    return { ok: false, reason: "target-account-not-active" };
  }
  if (target.institutionalStatus === "enabled") {
    return { ok: false, reason: "target-already-enabled" };
  }
  return { ok: true };
}

/**
 * Valida que el objetivo profesional o administrativo pueda revocarse
 * (TI2-137).
 *
 * Solo una cuenta en `enabled` y vigente (`active`) se revoca: una cuenta ya
 * `pending`, `disabled` o inactiva no opera y no hay nada que cortar.
 */
export function validateStaffRevocationTarget(target: StaffEnablementTarget): EnablementCheck {
  if (target.role !== "professional" && target.role !== "admin") {
    return { ok: false, reason: "target-not-staff" };
  }
  if (target.accountStatus !== "active") {
    return { ok: false, reason: "target-account-not-active" };
  }
  if (target.institutionalStatus !== "enabled") {
    return { ok: false, reason: "target-not-enabled" };
  }
  return { ok: true };
}

export type BootstrapCandidate = {
  readonly email: string;
  readonly role: EnablementRole;
};

export type BootstrapCheck =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: "bootstrap-email-not-institutional" | "bootstrap-role-not-admin";
    };

/**
 * Valida el candidato del arranque administrativo inicial.
 *
 * El arranque solo crea el primer Administrador del entorno con correo
 * institucional `@uct.cl` (personal); nunca crea Practicantes ni otros roles
 * y nunca se ejecuta cuando ya existe una cuenta administrativa. La estructura
 * mínima del correo (parte local no vacía y un solo `@`) la garantiza
 * `isInstitutionalEmail`: el arranque es de un solo uso y un correo
 * inválido como `@uct.cl` o `usuario@@uct.cl` dejaría la cuenta inicial
 * corrupta e incorregible por esta vía.
 */
export function validateBootstrapCandidate(candidate: BootstrapCandidate): BootstrapCheck {
  if (candidate.role !== "admin") return { ok: false, reason: "bootstrap-role-not-admin" };
  const normalized = normalizeEmail(candidate.email);
  if (!isInstitutionalEmail(normalized) || !normalized.endsWith("@uct.cl")) {
    return { ok: false, reason: "bootstrap-email-not-institutional" };
  }
  return { ok: true };
}

/**
 * Si el arranque puede convertir en el primer Administrador el perfil que dejó
 * el primer ingreso de esa misma identidad.
 *
 * El `tokenIdentifier` que pide el arranque solo existe después de que la
 * persona inicia sesión con Google, y ese inicio ya le crea su perfil: con un
 * correo de personal, Profesional pendiente (`initialProfileFor`). Sin esta
 * regla el arranque rechazaba siempre a quien había entrado, y no había forma
 * de crear el primer Administrador de un deployment nuevo. Solo se acepta
 * ese perfil tal como lo deja el primer ingreso, con el mismo correo que
 * declara el operador: un Profesional ya habilitado, revocado o con otro
 * correo se sigue rechazando.
 */
export function isFirstLoginBootstrapProfile(
  profile: {
    readonly role: Role;
    readonly email: string;
    readonly institutionalStatus: InstitutionalStatus;
    readonly accountStatus: AccountStatus;
  },
  email: string,
): boolean {
  return (
    profile.role === "professional" &&
    profile.institutionalStatus === "pending" &&
    profile.accountStatus === "active" &&
    normalizeEmail(profile.email) === normalizeEmail(email)
  );
}

/** Rol al que el operador puede corregir un Estudiante del primer ingreso (TI2-182). */
export type ReclassifiedRole = "intern" | "professional";

/** Perfil de Estudiante que el operador quiere corregir (TI2-182). */
export type StudentReclassificationTarget = {
  readonly role: Role;
  readonly email: string;
  /** Verdadero si el perfil ya tiene solicitudes o acompañamientos como Estudiante. */
  readonly hasStudentActivity: boolean;
};

export type StudentReclassificationRejection =
  | "target-not-student"
  | "target-email-not-student"
  | "target-has-student-activity";

export type StudentReclassificationCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: StudentReclassificationRejection };

/**
 * Decide si un perfil de Estudiante puede pasar a Practicante o a cuenta de
 * prueba (Profesional `@alu.uct.cl`) pendiente (TI2-182).
 *
 * El primer ingreso crea como Estudiante a cualquier cuenta `@alu.uct.cl`,
 * también a quien el operador aún no registraba con su rol: su rol no se
 * deduce del correo. La corrección solo aplica a un Estudiante con correo
 * `@alu.uct.cl`, el único que crea el primer ingreso, y sin actividad propia: una solicitud o un acompañamiento ya
 * registrados son datos del Estudiante que no deben quedar a nombre de otro
 * rol. El resultado queda pendiente, así que la habilitación sigue siendo
 * decisión del profesional o del Administrador (`checkInternEnablement` o
 * `checkTestProfessionalEnablement`).
 */
export function checkStudentReclassification(
  target: StudentReclassificationTarget,
): StudentReclassificationCheck {
  if (target.role !== "student") return { ok: false, reason: "target-not-student" };
  if (getInstitutionalPopulation(normalizeEmail(target.email)) !== "estudiante") {
    return { ok: false, reason: "target-email-not-student" };
  }
  if (target.hasStudentActivity) return { ok: false, reason: "target-has-student-activity" };
  return { ok: true };
}

/** Máximo de caracteres del motivo de revocación de una cuenta (TI4-84). */
export const ACCOUNT_REVOCATION_REASON_MAX_LENGTH = 500;

/**
 * Motivo opcional de la revocación, recortado (TI4-84). Sin texto, o solo con
 * espacios, no hay motivo; sobre el máximo se rechaza en vez de truncarse.
 */
export function toRevocationReason(
  raw: string | undefined,
): { readonly ok: true; readonly reason?: string } | { readonly ok: false } {
  const reason = raw?.trim() ?? "";
  if (reason === "") return { ok: true };
  if (reason.length > ACCOUNT_REVOCATION_REASON_MAX_LENGTH) return { ok: false };
  return { ok: true, reason };
}
