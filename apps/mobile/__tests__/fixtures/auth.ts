import type { InstitutionalAuthPort } from "@/application/auth-port";
import type { AuthSession } from "@/domain/auth-models";

export const studentSession: AuthSession = {
  user: {
    id: "student-1",
    displayName: "Valentina Rojas",
    email: "estudiante@cereti.test",
    role: "estudiante",
    assignedAccompaniments: [],
  },
};

export const professionalSession: AuthSession = {
  user: {
    id: "professional-1",
    displayName: "Sam Profesional",
    email: "profesional@cereti.test",
    role: "profesional",
    assignedAccompaniments: [],
  },
};

export const assignedInternSession: AuthSession = {
  user: {
    id: "intern-assigned-1",
    displayName: "Rocío Practicante",
    email: "practicante@cereti.test",
    role: "practicante",
    assignedAccompaniments: [{ id: "assigned-1", title: "Apoyo académico" }],
  },
};

export const unassignedInternSession: AuthSession = {
  user: {
    id: "intern-unassigned-1",
    displayName: "Practicante sin asignación",
    email: "practicante-sin-asignacion@cereti.test",
    role: "practicante",
    assignedAccompaniments: [],
  },
};

export const administratorSession: AuthSession = {
  user: {
    id: "administrator-1",
    displayName: "Pat Administrador",
    email: "administrador@cereti.test",
    role: "administrador",
    assignedAccompaniments: [],
  },
};

export function createAuthStub(
  overrides: Partial<InstitutionalAuthPort> = {},
): InstitutionalAuthPort {
  return {
    restoreSession: async () => null,
    signInInstitutional: async () => studentSession,
    logout: async () => undefined,
    readDemoAccess: async () => [],
    signInDemo: async () => null,
    ...overrides,
  };
}
