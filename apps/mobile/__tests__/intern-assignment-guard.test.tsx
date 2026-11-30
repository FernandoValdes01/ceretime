import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { internHasAssignmentAccess } from "../src/presentation/navigation/intern-routes";
import { InternAssignmentGuard } from "../src/presentation/navigation/intern-assignment-guard";

let mockAuthMode: "institutional" | "demo" = "institutional";
let mockAssignments: { id: string; title: string }[] = [];

jest.mock("../src/composition/mobile-dependencies", () => ({
  mobileDependencies: {
    get internAccompanimentReader() {
      return { checksRemoteAccess: mockAuthMode === "institutional" };
    },
  },
}));
jest.mock("../src/presentation/navigation/session", () => ({
  useNavigationSession: () => ({
    session: { user: { role: "practicante", assignedAccompaniments: mockAssignments } },
  }),
}));
jest.mock("../src/presentation/navigation/role-guard", () => ({
  RoleGuard: ({ children }: { children: unknown }) => children,
}));
jest.mock("expo-router", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return { Redirect: ({ href }: { href: string }) => <MockText>{`redirige a ${href}`}</MockText> };
});

const assignment = { id: "accompaniments:1", title: "Apoyo en evaluaciones" };

describe("acceso del Practicante a sus asignaciones", () => {
  test("con ingreso institucional decide el servidor aunque la sesión no traiga asignaciones", () => {
    expect(internHasAssignmentAccess([], true)).toBe(true);
    expect(internHasAssignmentAccess([], false)).toBe(false);
    expect(internHasAssignmentAccess([assignment], false)).toBe(true);
    expect(internHasAssignmentAccess([{ id: " ", title: "" }], false)).toBe(false);
  });

  test("con ingreso institucional el listado se muestra y la pantalla de espera redirige a él", () => {
    mockAuthMode = "institutional";
    mockAssignments = [];
    const { unmount } = render(
      <InternAssignmentGuard state="assigned">
        <Text>listado</Text>
      </InternAssignmentGuard>,
    );
    expect(screen.getByText("listado")).toBeTruthy();
    unmount();

    render(
      <InternAssignmentGuard state="unassigned">
        <Text>sin asignaciones</Text>
      </InternAssignmentGuard>,
    );
    expect(screen.getByText("redirige a /practicante/asignaciones")).toBeTruthy();
  });

  test("en demostración, sin asignaciones en la sesión, el Practicante ve la pantalla de espera", () => {
    mockAuthMode = "demo";
    mockAssignments = [];
    render(
      <InternAssignmentGuard state="assigned">
        <Text>listado</Text>
      </InternAssignmentGuard>,
    );
    expect(screen.queryByText("listado")).toBeNull();
    expect(screen.getByText("redirige a /practicante/sin-asignacion")).toBeTruthy();
  });

  test("en demostración, con asignaciones válidas, el Practicante ve el listado", () => {
    mockAuthMode = "demo";
    mockAssignments = [assignment];
    render(
      <InternAssignmentGuard state="assigned">
        <Text>listado</Text>
      </InternAssignmentGuard>,
    );
    expect(screen.getByText("listado")).toBeTruthy();
  });
});
