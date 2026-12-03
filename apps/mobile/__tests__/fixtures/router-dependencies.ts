import type { AdministratorAccountsPort } from "@/application/administrator-accounts-port";
import type { ProfessionalAgendaDayViewModel } from "@/application/professional-agenda-view-models";
import type { ProfessionalReviewPort } from "@/application/professional-review-port";
import type {
  StudentRequestSubmissionReceipt,
  StudentAreaSnapshot,
} from "@/domain/student-area-models";
import type { InternAccompaniment } from "@/domain/intern-accompaniment-models";
import type { ProfessionalAccompaniment } from "@/domain/professional-accompaniment-models";
import type { ProfessionalRequest } from "@/domain/professional-review-models";
import type { StaffAccount } from "@/domain/administrator-account-models";
import { AccompanimentAccessDeniedError } from "@/domain/accompaniment-access-denied-error";
import { act, fireEvent, screen } from "@testing-library/react-native";
import type { AuthSession } from "@/domain/auth-models";
import { createLocalAccessibilityPreferencesAdapter } from "@/infrastructure/local-accessibility-preferences-adapter";
import {
  administratorSession,
  assignedInternSession,
  createAuthStub,
  professionalSession,
  studentSession,
  unassignedInternSession,
} from "./auth";
const sessions: Readonly<Record<string, AuthSession>> = {
  Estudiante: studentSession,
  Profesional: professionalSession,
  Practicante: assignedInternSession,
  "Practicante sin asignación": unassignedInternSession,
  Administrador: administratorSession,
};

let nextSession: AuthSession | null = null;

export async function loginAs(label: string) {
  const session = sessions[label];
  if (!session) throw new Error(`No hay una sesión de prueba para el rol ${label}.`);
  nextSession = session;
  const account = session.user.role === "student" ? "@alu.uct.cl" : "@uct.cl";
  const button = await screen.findByRole("button", { name: `Continuar con cuenta ${account}` });
  await act(async () => fireEvent.press(button));
}

export const receipt: StudentRequestSubmissionReceipt = {
  requestId: "SOL-PRUEBA-006",
  receivedAt: "2026-09-10T12:00:00.000Z",
};

const acceptedRequest = {
  id: "SOL-PRUEBA-001",
  status: "accepted",
  createdAt: "2026-08-10T15:00:00.000Z",
  accessNeeds: "Material digital accesible",
} as const;

export const studentArea: StudentAreaSnapshot = {
  student: studentSession.user,
  requests: [
    acceptedRequest,
    {
      ...acceptedRequest,
      id: "SOL-PRUEBA-002",
      status: "under_review",
      createdAt: "2026-09-01T12:00:00.000Z",
    },
    {
      ...acceptedRequest,
      id: "SOL-PRUEBA-004",
      status: "awaiting_information_or_acceptance",
      createdAt: "2026-09-08T12:00:00.000Z",
    },
    { ...acceptedRequest, id: "SOL-PRUEBA-005", createdAt: "2026-08-25T14:10:00.000Z" },
  ],
  accompaniments: [
    {
      id: "accompaniments:primero",
      requestId: acceptedRequest.id,
      status: "active",
      objective: "Participar en clases",
      accessNeeds: "Material digital accesible",
    },
    {
      id: "accompaniments:segundo",
      requestId: "SOL-PRUEBA-005",
      status: "paused",
      objective: "Preparar evaluaciones",
      accessNeeds: "Tiempo adicional",
    },
  ],
};

export const assignedAccompaniment: InternAccompaniment = {
  id: "assigned-1",
  objective: "Organizar apoyos para participar en actividades académicas.",
  status: "active",
  view: "minimized",
};

export const professionalAccompaniment: ProfessionalAccompaniment = {
  id: "ACO-PRO-001",
  studentName: "Camila Muñoz",
  objective: "Coordinar apoyos para participar en las evaluaciones del semestre.",
  status: "active",
};

export const agenda: ProfessionalAgendaDayViewModel = {
  id: "agenda-2026-11-05",
  weekdayLabel: "Jueves",
  dateLabel: "Jueves, 5 de noviembre",
  appointments: [
    {
      id: "appointment-martin-gomez",
      startTime: "09:00",
      endTime: "10:00",
      studentName: "Martín Gómez",
      title: "Seguimiento",
      location: "Sala C-204",
      modality: "inPerson",
      color: "teal",
      summary: "Revisión del avance del acompañamiento y próximos acuerdos.",
    },
  ],
};

export const receivedRequest: ProfessionalRequest = {
  id: "SOL-PRO-001",
  studentId: "students:1",
  status: "received",
  createdAt: "2026-09-16T13:00:00.000Z",
  availableActions: ["startReview"],
};

export const reviewStarted = {
  action: "startReview",
  message: "La solicitud quedó en revisión.",
  request: { ...receivedRequest, status: "under_review", availableActions: ["requestInformation"] },
} satisfies Awaited<ReturnType<ProfessionalReviewPort["performProfessionalRequestAction"]>>;

export const pendingAccount: StaffAccount = {
  id: "staff-account-professional-1",
  displayName: "Alex Rojas",
  email: "alex@uct.cl",
  role: "professional",
  status: "pending",
};

export function accountsPort(
  overrides: Partial<AdministratorAccountsPort> = {},
): AdministratorAccountsPort {
  return {
    readStaffAccounts: async () => [pendingAccount],
    readStaffAccount: async () => ({ account: pendingAccount, history: [] }),
    enableStaffAccount: jest.fn(),
    revokeStaffAccount: jest.fn(),
    ...overrides,
  };
}

function createRouterDependencies() {
  const studentAreaReader = { readStudentArea: async () => studentArea };
  return {
    authPort: createAuthStub({ signInInstitutional: async () => nextSession }),
    accessibilityPreferencesPort: createLocalAccessibilityPreferencesAdapter(),
    speechPort: {
      speak: jest.fn().mockResolvedValue({ status: "completed" }),
      stop: jest.fn().mockResolvedValue(undefined),
    },
    speechRecognitionPort: {
      recognize: jest.fn().mockResolvedValue({ status: "unavailable" }),
      stop: jest.fn().mockResolvedValue(undefined),
    },
    studentAreaReader,
    createStudentAreaReader: () => studentAreaReader,
    studentRequestSubmitter: {
      submitStudentRequest: jest.fn().mockResolvedValue(receipt),
      requestActions: { execute: jest.fn() },
    },
    studentAvailabilityPort: {
      searchSlots: jest.fn().mockResolvedValue({
        status: "available",
        items: [
          {
            id: "slot-1",
            startAt: Date.UTC(2026, 10, 12, 13),
            endAt: Date.UTC(2026, 10, 12, 14),
            modality: "online",
          },
        ],
        hasMore: false,
        nextCursor: null,
      }),
    },
    notificationsPort: {
      list: async () => ({ page: [], continueCursor: "", isDone: true }),
      open: jest.fn(),
      markRead: jest.fn(),
    },
    administratorAccountsPort: accountsPort(),
    internAccompanimentReader: {
      checksRemoteAccess: true,
      readAssignedAccompaniments: async (internId: string) =>
        internId === assignedInternSession.user.id ? [assignedAccompaniment] : [],
      async readAssignedAccompaniment(_internId: string, id: string) {
        if (id !== assignedAccompaniment.id) throw new AccompanimentAccessDeniedError();
        return assignedAccompaniment;
      },
    },
    professionalAccompanimentReader: {
      readAccompaniments: async () => [professionalAccompaniment],
      async readAccompaniment(id: string) {
        if (id !== professionalAccompaniment.id) throw new AccompanimentAccessDeniedError();
        return professionalAccompaniment;
      },
    },
    professionalAgendaReader: { readProfessionalAgenda: async () => agenda },
    professionalReviewPort: {
      readProfessionalRequests: async () => [receivedRequest],
      performProfessionalRequestAction: jest.fn(),
    },
  };
}

export const mobileDependencies = createRouterDependencies();

export function resetRouterDependencies() {
  nextSession = null;
  Object.assign(mobileDependencies, createRouterDependencies());
}
