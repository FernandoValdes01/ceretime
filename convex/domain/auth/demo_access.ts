import type { Role } from "../identity/roles";

/**
 * Dominio puro del acceso de prueba para la evaluación.
 *
 * La entrada directa por rol existe solo mientras el operador mantiene
 * `DEMO_LOGIN_ENABLED === "true"` en el deployment. Las cuentas son ficticias,
 * una por rol, y su autorización es la misma de cualquier cuenta: cada
 * función guardada sigue leyendo el rol del perfil. Al retirar la variable, la
 * entrada directa desaparece y estas cuentas ya no pueden entrar.
 */

export type DemoAccount = {
  readonly role: Role;
  readonly email: string;
  readonly fullName: string;
};

/** Una cuenta por rol, en el orden en que la pantalla de acceso las ofrece. */
export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { role: "student", email: "demo.estudiante@alu.uct.cl", fullName: "Estudiante de Prueba" },
  { role: "professional", email: "demo.profesional@uct.cl", fullName: "Profesional de Prueba" },
  { role: "intern", email: "demo.practicante@alu.uct.cl", fullName: "Practicante de Prueba" },
  { role: "admin", email: "demo.administrador@uct.cl", fullName: "Administrador de Prueba" },
];

/**
 * Proveedor con que se marca en Better Auth una cuenta creada por la carga de
 * prueba. La entrada directa solo abre cuentas con esta marca.
 */
export const DEMO_PROVIDER_ID = "demo";

export function isDemoLoginEnabled(flag: string | undefined): boolean {
  return flag === "true";
}

const DEMO_EMAIL_PREFIX = "demo.";
const DEMO_DOMAINS = ["@uct.cl", "@alu.uct.cl"] as const;
const OPERATOR_DOMAIN = "@alu.uct.cl";

/**
 * Verdadero para los correos ficticios de la carga de prueba (`demo.*` en un
 * dominio institucional): las cuatro cuentas por rol y los estudiantes de
 * apoyo. Las personas reales no usan ese prefijo.
 */
export function isDemoEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return (
    normalized.startsWith(DEMO_EMAIL_PREFIX) &&
    DEMO_DOMAINS.some((domain) => normalized.endsWith(domain))
  );
}

/**
 * Una cuenta de prueba solo opera sobre datos ficticios: si quien actúa es
 * de prueba y el destino no lo es, la operación se rechaza.
 */
export function crossesDemoScope(callerEmail: string, targetEmail: string): boolean {
  return isDemoEmail(callerEmail) && !isDemoEmail(targetEmail);
}

/**
 * Quién puede elegir un rol de prueba: un correo `@alu.uct.cl` incluido en
 * `DEMO_ALLOWED_EMAILS` (lista separada por comas). Sin lista, nadie.
 */
export function isDemoOperator(allowedEmails: string | undefined, email: unknown): boolean {
  if (allowedEmails === undefined || typeof email !== "string") return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized.endsWith(OPERATOR_DOMAIN) || isDemoEmail(normalized)) return false;
  return allowedEmails
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .includes(normalized);
}
