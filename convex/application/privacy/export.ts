import { PRIVACY_REQUEST_PAGE_LIMIT_MAX } from "./queries";
import {
  errResult,
  okResult,
  unauthorizedError,
  type ApiResult,
} from "../../domain/errors/api_error";
import { guardPrivacyTreatment } from "./blocking";
import type { PrivacyBlockGuardReader } from "./blocking";
import type { PrivacyProfileReader, PrivacyRequestReader, PrivacyRequestRecord } from "./ports";
import { toOwnProjection } from "./projection";

/**
 * Exportación de datos personales del titular (TI2-173).
 *
 * Capa de Aplicación: genera una descarga protegida en formato estructurado
 * (JSON) con la información propia del titular, excluyendo notas internas y
 * datos de terceros. Respeta un bloqueo vigente sobre los datos personales y
 * registra la operación mediante el puerto de persistencia.
 *
 * Sigue la decisión autorizada de una solicitud formal de acceso o portabilidad:
 * si existe una con `effect: "authorized"`, el titular ya cuenta con la
 * autorización registrada; en caso contrario (sin solicitud o denegada) se
 * mantiene la exclusión por defecto.
 *
 * Opera con datos ficticios.
 */

export interface PersonalDataExportRequest {
  readonly id: string;
  readonly kind: string;
  readonly status: string;
  readonly receivedAt: number;
  readonly dueAt: number;
  readonly effect?: "authorized" | "preserved";
}

export interface PersonalDataExportData {
  readonly profile: {
    readonly fullName: string;
    readonly email: string;
    readonly role: string;
    readonly institutionalStatus: string;
    readonly accountStatus: string;
  };
  readonly privacyRequests: readonly PersonalDataExportRequest[];
  readonly accompanimentRequests?: readonly {
    readonly id: string;
    readonly status: string;
    readonly createdAt: number;
  }[];
}

export interface PersonalDataExportOutput<ExportId extends string = string> {
  readonly exportId: ExportId;
  readonly exportedAt: number;
  readonly format: string;
  readonly fileName: string;
  readonly content: string;
}

export interface PersonalDataAccompanimentRequestReader<UserId extends string> {
  listByStudent(
    studentId: UserId,
  ): Promise<
    readonly { readonly id: string; readonly status: string; readonly createdAt: number }[]
  >;
}

export interface PersonalDataExportDeps<UserId extends string, ExportId extends string> {
  readonly profiles: PrivacyProfileReader<UserId>;
  readonly requests: PrivacyRequestReader<string, UserId>;
  readonly accompanimentRequests: PersonalDataAccompanimentRequestReader<UserId>;
  readonly blocks: PrivacyBlockGuardReader<UserId>;
  readonly now: () => number;
  readonly recordExport: (input: {
    readonly subjectId: UserId;
    readonly format: string;
    readonly fileName: string;
    readonly content: string;
    readonly exportedAt: number;
  }) => Promise<ExportId>;
}

export async function exportPersonalDataUseCase<UserId extends string, ExportId extends string>(
  deps: PersonalDataExportDeps<UserId, ExportId>,
  input: { readonly tokenIdentifier: string | null },
): Promise<ApiResult<PersonalDataExportOutput<ExportId>>> {
  const profile = await deps.profiles.findProfile(input.tokenIdentifier);
  if (profile === null) {
    return errResult(unauthorizedError());
  }

  const treatment = await guardPrivacyTreatment(
    { blocks: deps.blocks, now: deps.now },
    { subjectId: profile._id, category: "account_profile", treatment: "export" },
  );
  if (treatment.status === "blocked") {
    return errResult({
      code: "conflict",
      message: "El tratamiento de datos está suspendido por un bloqueo vigente.",
    });
  }

  // Lee todas las solicitudes propias (sin tope silencioso) y proyecta con la
  // misma vista que usa el titular, así `effect` se calcula en un solo lugar.
  const all: PrivacyRequestRecord<string, UserId>[] = [];
  let cursor: string | null = null;
  let isDone = false;
  while (!isDone) {
    const page = await deps.requests.listByRequester(profile._id, {
      numItems: PRIVACY_REQUEST_PAGE_LIMIT_MAX,
      cursor,
    });
    all.push(...page.page);
    isDone = page.isDone;
    cursor = page.continueCursor;
  }

  const privacyRequests: PersonalDataExportRequest[] = all.map((record) => {
    const projection = toOwnProjection(record);
    return {
      id: projection.id as string,
      kind: projection.kind,
      status: projection.status,
      receivedAt: projection.receivedAt,
      dueAt: projection.dueAt,
      effect: projection.effect,
    };
  });

  // Sigue la decisión autorizada de una solicitud formal de acceso o
  // portabilidad: solo si existe una concedida se incluyen las solicitudes de
  // servicio (información restringida); en caso contrario se mantienen
  // excluidas por defecto.
  const hasAuthorizedFormalRequest = privacyRequests.some(
    (request) =>
      (request.kind === "access" || request.kind === "portability") &&
      request.effect === "authorized",
  );

  const accompanimentBlock = await guardPrivacyTreatment(
    { blocks: deps.blocks, now: deps.now },
    { subjectId: profile._id, category: "accompaniment_requests", treatment: "export" },
  );
  const includeAccompanimentRequests =
    hasAuthorizedFormalRequest && accompanimentBlock.status === "ok";

  const data: PersonalDataExportData = {
    profile: {
      fullName: profile.fullName ?? "",
      email: profile.email ?? "",
      role: profile.role,
      institutionalStatus: profile.institutionalStatus,
      accountStatus: profile.accountStatus,
    },
    privacyRequests,
    ...(includeAccompanimentRequests
      ? { accompanimentRequests: await deps.accompanimentRequests.listByStudent(profile._id) }
      : {}),
  };

  const exportedAt = deps.now();
  const payload = { ...data, exportedAt };
  const content = JSON.stringify(payload, null, 2);
  const fileName = "datos-personales.json";
  const exportId = await deps.recordExport({
    subjectId: profile._id,
    format: "json",
    fileName,
    content,
    exportedAt,
  });

  return okResult({
    exportId,
    exportedAt,
    format: "json",
    fileName,
    content,
  });
}

export interface DownloadPersonalDataExportDeps<UserId extends string, ExportId extends string> {
  readonly profiles: PrivacyProfileReader<UserId>;
  readonly blocks: PrivacyBlockGuardReader<UserId>;
  readonly now: () => number;
  readonly getExport: (exportId: ExportId) => Promise<{
    readonly id: ExportId;
    readonly subjectId: UserId;
    readonly format: string;
    readonly fileName: string;
    readonly content: string;
    readonly exportedAt: number;
  } | null>;
}

export async function downloadPersonalDataExportUseCase<
  UserId extends string,
  ExportId extends string,
>(
  deps: DownloadPersonalDataExportDeps<UserId, ExportId>,
  input: { readonly tokenIdentifier: string | null; readonly exportId: ExportId },
): Promise<ApiResult<PersonalDataExportOutput<ExportId>>> {
  const profile = await deps.profiles.findProfile(input.tokenIdentifier);
  if (profile === null) {
    return errResult(unauthorizedError());
  }

  const record = await deps.getExport(input.exportId);
  if (record === null || record.subjectId !== profile._id) {
    return errResult(unauthorizedError());
  }

  const treatment = await guardPrivacyTreatment(
    { blocks: deps.blocks, now: deps.now },
    { subjectId: profile._id, category: "account_profile", treatment: "export" },
  );
  if (treatment.status === "blocked") {
    return errResult({
      code: "conflict",
      message: "El tratamiento de datos está suspendido por un bloqueo vigente.",
    });
  }

  const accompanimentBlock = await guardPrivacyTreatment(
    { blocks: deps.blocks, now: deps.now },
    { subjectId: profile._id, category: "accompaniment_requests", treatment: "export" },
  );

  let content = record.content;
  if (accompanimentBlock.status === "blocked") {
    try {
      const parsed = JSON.parse(content);
      if (parsed && typeof parsed === "object" && "accompanimentRequests" in parsed) {
        delete parsed.accompanimentRequests;
        content = JSON.stringify(parsed, null, 2);
      }
    } catch {
      // Si el contenido no es JSON válido, se entrega tal cual.
    }
  }

  return okResult({
    exportId: record.id,
    exportedAt: record.exportedAt,
    format: record.format,
    fileName: record.fileName,
    content,
  });
}
