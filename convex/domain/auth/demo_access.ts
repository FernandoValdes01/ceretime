import type { Role } from "../identity/roles";

/**
 * Dominio puro del acceso de prueba para la evaluación.
 *
 * El acceso con correo y contraseña existe solo mientras el operador mantiene
 * `DEMO_LOGIN_ENABLED === "true"` en el deployment. Las cuentas son ficticias,
 * una por rol, y su autorización es la misma de cualquier cuenta: cada
 * función guardada sigue leyendo el rol del perfil. Al retirar la variable, el
 * inicio con contraseña desaparece y estas cuentas ya no pueden entrar.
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

/** Largo mínimo de `DEMO_PASSWORD`: la contraseña se comparte, no se adivina. */
export const DEMO_PASSWORD_MIN_LENGTH = 12;

export function isDemoLoginEnabled(flag: string | undefined): boolean {
  return flag === "true";
}

/**
 * Rutas de Better Auth que cambiarían la contraseña, el correo o la cuenta.
 * Las cuentas de prueba son compartidas: nadie puede bloquearlas a los demás.
 */
const CREDENTIAL_CHANGE_PATHS: readonly string[] = [
  "/change-password",
  "/set-password",
  "/change-email",
  "/request-password-reset",
  "/forget-password",
  "/reset-password",
  "/delete-user",
];

export function changesSharedCredentials(path: string): boolean {
  return CREDENTIAL_CHANGE_PATHS.some(
    (blocked) => path === blocked || path.startsWith(`${blocked}/`),
  );
}
