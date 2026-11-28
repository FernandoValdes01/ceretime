import {
  errResult,
  okResult,
  unauthorizedError,
  type ApiResult,
} from "../../domain/errors/api_error";
import { guardPrivacyTreatment } from "./blocking";
import type { PrivacyBlockGuardReader } from "./blocking";
import type { PrivacyProfileReader } from "./ports";

/**
 * Exportación de datos personales del titular (TI2-173).
 *
 * Capa de Aplicación: genera una descarga protegida en formato estructurado
 * (JSON) con la información propia del titular, excluyendo notas internas y
 * datos de terceros. Respeta un bloqueo vigente sobre los datos personales y
 * registra la operación mediante el puerto de persistencia.
 *
 * Opera con datos ficticios.
 */

export interface PersonalDataExportData {
  readonly profile: {
    readonly fullName: string;
    readonly email: string;
    readonly role: string;
    readonly institutionalStatus: string;
    readonly accountStatus: string;
  };
  readonly privacyRequests: readonly {
    readonly id: string;
    readonly kind: string;
    readonly status: string;
    readonly receivedAt: number;
    readonly dueAt: number;
    readonly effect?: string;
  }[];
  /** Alias de compatibilidad: mismos datos que `privacyRequests`. */
  readonly requests: readonly {
    readonly id: string;
    readonly kind: string;
    readonly status: string;
    readonly receivedAt: number;
    readonly dueAt: number;
    readonly effect?: string;
  }[];
}

export interface PersonalDataExportOutput<ExportId extends string = string> {
  readonly exportId: ExportId;
  readonly exportedAt: number;
  readonly format: string;
  readonly fileName: string;
  readonly content: string;
}

export interface PersonalDataExportDeps<UserId extends string, ExportId extends string> {
  readonly profiles: PrivacyProfileReader<UserId>;
  readonly blocks: PrivacyBlockGuardReader<UserId>;
  readonly now: () => number;
  readonly readPersonalData: (subjectId: UserId) => Promise<PersonalDataExportData>;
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

  const data = await deps.readPersonalData(profile._id);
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
): Promise<ApiResult<Omit<PersonalDataExportOutput<ExportId>, "data">>> {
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

  return okResult({
    exportId: record.id,
    exportedAt: record.exportedAt,
    format: record.format,
    fileName: record.fileName,
    content: record.content,
  });
}
