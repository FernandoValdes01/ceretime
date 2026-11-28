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

/**
 * Compara el código de acceso de prueba sin cortar en la primera diferencia,
 * para que el tiempo de respuesta no revele cuántos caracteres coinciden. Sin
 * `DEMO_LOGIN_CODE` configurado ningún código sirve: la entrada queda cerrada.
 */
export function matchesDemoCode(expected: string | undefined, given: unknown): boolean {
  if (expected === undefined || expected === "" || typeof given !== "string") return false;
  let difference = expected.length ^ given.length;
  for (let index = 0; index < expected.length; index++) {
    difference |= expected.charCodeAt(index) ^ given.charCodeAt(index % Math.max(given.length, 1));
  }
  return difference === 0;
}
