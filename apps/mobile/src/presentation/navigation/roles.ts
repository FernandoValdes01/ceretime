import type { Role } from "../../domain/auth-models";

// Cada rol del dominio común con su nombre visible y la sección donde vive; las rutas conservan el nombre en español.
export const roles = [
  { id: "student", label: "Estudiante", href: "/estudiante" },
  { id: "professional", label: "Profesional", href: "/profesional" },
  { id: "intern", label: "Practicante", href: "/practicante" },
  { id: "admin", label: "Administrador", href: "/administrador" },
] as const satisfies readonly { id: Role; label: string; href: string }[];

function roleEntry(role: Role) {
  return roles.find((entry) => entry.id === role)!;
}

export function getRoleHome(role: Role) {
  return roleEntry(role).href;
}

export function getRoleLabel(role: Role) {
  return roleEntry(role).label;
}
