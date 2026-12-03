import type { Id } from "../../../convex/_generated/dataModel";
import { ConvexError } from "convex/values";
import type {
  BackendCreatedRequest,
  BackendStudentAccompaniment,
  BackendStudentRequest,
} from "../src/infrastructure/backend-contracts";
import {
  mapBackendStudentAccompaniment,
  mapBackendStudentRequest,
  mapCreatedRequestToReceipt,
  mapProfessionalActionToContract,
} from "../src/infrastructure/backend-contract-mappers";
import { toMobileOperationError } from "../src/presentation/to-mobile-operation-error";

const requestId = "SOL-DEMO-001" as Id<"requests">;
const studentId = "users:student-demo-1" as Id<"users">;

const backendRequest: BackendStudentRequest = {
  _id: requestId,
  studentId,
  status: "awaiting_information_or_acceptance",
  accessNeeds: "Comunicación escrita",
  createdAt: Date.parse("2026-09-15T15:30:00.000Z"),
};

describe("adaptadores de contratos TI2 para Mobile", () => {
  it("mapea identificadores y fechas del contrato a la vista de Mobile", () => {
    expect(mapBackendStudentRequest(backendRequest)).toEqual({
      id: "SOL-DEMO-001",
      status: "awaiting_information_or_acceptance",
      createdAt: "2026-09-15T15:30:00.000Z",
      accessNeeds: "Comunicación escrita",
    });
  });

  it("conserva los campos del acompañamiento y su solicitud de origen", () => {
    const accompaniment: BackendStudentAccompaniment = {
      _id: "accompaniments:demo-1" as Id<"accompaniments">,
      studentId,
      status: "active",
      objective: "Participar en actividades académicas",
      accessNeeds: "Comunicación escrita",
      referenceCode: "CER-7KQ2-M9XD",
      requestId,
      view: "full",
    };

    expect(mapBackendStudentAccompaniment(accompaniment)).toStrictEqual({
      id: "accompaniments:demo-1",
      status: "active",
      objective: "Participar en actividades académicas",
      accessNeeds: "Comunicación escrita",
      requestId: "SOL-DEMO-001",
    });
  });

  it("convierte la respuesta pública de creación al recibo que espera el formulario", () => {
    const createdRequest: BackendCreatedRequest = {
      ...backendRequest,
      status: "received",
    };

    expect(mapCreatedRequestToReceipt(createdRequest)).toEqual({
      requestId: "SOL-DEMO-001",
      receivedAt: "2026-09-15T15:30:00.000Z",
    });
  });

  it("exige el motivo y el objetivo que requieren las operaciones públicas", () => {
    expect(mapProfessionalActionToContract("SOL-DEMO-001", "startReview")).toEqual({
      kind: "takeRequest",
      args: { requestId: "SOL-DEMO-001" },
    });
    expect(mapProfessionalActionToContract("SOL-DEMO-001", "requestInformation")).toEqual({
      kind: "unsupported",
      reason: "reason_required",
    });
    expect(
      mapProfessionalActionToContract("SOL-DEMO-001", "requestInformation", {
        reason: "  Falta un dato  ",
      }),
    ).toEqual({
      kind: "requestAdditionalInformation",
      args: { requestId: "SOL-DEMO-001", reason: "Falta un dato" },
    });
    expect(mapProfessionalActionToContract("SOL-DEMO-001", "accept")).toEqual({
      kind: "unsupported",
      reason: "objective_required",
    });
    expect(
      mapProfessionalActionToContract("SOL-DEMO-001", "accept", {
        objective: "  Acordar apoyos  ",
      }),
    ).toEqual({
      kind: "acceptRequest",
      args: { requestId: "SOL-DEMO-001", objective: "Acordar apoyos" },
    });
  });

  it("muestra sólo las formas públicas de error y reemplaza los demás mensajes", () => {
    expect(
      toMobileOperationError(
        { data: { code: "FORBIDDEN", message: "No autorizado" } },
        "No se pudo cargar.",
      ),
    ).toEqual(new Error("No se pudo cargar."));
    expect(
      toMobileOperationError(
        { data: { code: "INTERNAL", message: "Detalle interno" } },
        "No se pudo cargar.",
      ),
    ).toEqual(new Error("No se pudo cargar."));
    expect(
      toMobileOperationError(new Error("detalle interno no público"), "No se pudo cargar."),
    ).toEqual(new Error("No se pudo cargar."));
    expect(
      toMobileOperationError(
        new Error("La necesidad de acceso supera el máximo permitido (2000 caracteres)"),
        "No se pudo enviar.",
      ),
    ).toEqual(new Error("La necesidad de acceso supera el máximo permitido (2000 caracteres)"));
    expect(toMobileOperationError(new ConvexError("No autorizado"), "No se pudo cargar.")).toEqual(
      new Error("No autorizado"),
    );
  });
});
