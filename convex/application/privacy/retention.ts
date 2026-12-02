import {
  errResult,
  okResult,
  unauthorizedError,
  type ApiResult,
} from "../../domain/errors/api_error";
import { canRespondToPrivacyRequest } from "../../domain/authorization/permissions";
import {
  type PrivacyDataCategory,
  type PrivacyRetentionDisposition,
  type PrivacyRetentionExceptionKind,
} from "../../domain/privacy/privacy_controls";
import type { PrivacyProfileReader } from "./ports";

/**
 * Configuración de conservación y excepciones (TI2-174).
 *
 * Capa de Aplicación: decide el permiso con Dominio (Administrador con cuenta
 * vigente) y delega la persistencia en el puerto de conservación. Presentación
 * solo compone adaptadores y usa `unwrapApiResult`.
 */

export interface RetentionRuleSummary<RuleId extends string = string> {
  readonly ruleId: RuleId;
}

export interface RetentionExceptionSummary<ExceptionId extends string = string> {
  readonly exceptionId: ExceptionId;
}

export interface PrivacyRetentionReader<UserId extends string, ExceptionId extends string> {
  listActiveForCategory(
    category: PrivacyDataCategory,
    now: number,
  ): Promise<
    readonly {
      readonly id: ExceptionId;
      readonly subjectId?: UserId;
      readonly category: PrivacyDataCategory;
      readonly kind: PrivacyRetentionExceptionKind;
      readonly startsAt: number;
      readonly expiresAt?: number;
      readonly liftedAt?: number;
    }[]
  >;
  listActiveForSubject(
    subjectId: UserId,
    now: number,
  ): Promise<
    readonly {
      readonly id: ExceptionId;
      readonly subjectId?: UserId;
      readonly category: PrivacyDataCategory;
      readonly kind: PrivacyRetentionExceptionKind;
      readonly startsAt: number;
      readonly expiresAt?: number;
      readonly liftedAt?: number;
    }[]
  >;
}

export interface PrivacyRetentionStore<
  UserId extends string,
  RuleId extends string,
  ExceptionId extends string,
  RequestId extends string = string,
> extends PrivacyRetentionReader<UserId, ExceptionId> {
  upsertRule(input: {
    readonly category: PrivacyDataCategory;
    readonly retentionDays?: number;
    readonly disposition: PrivacyRetentionDisposition;
    readonly legalBasisNote?: string;
    readonly updatedBy: UserId;
    readonly updatedAt: number;
  }): Promise<
    { readonly status: "saved"; readonly ruleId: RuleId } | { readonly status: "invalid_reference" }
  >;
  createException(input: {
    readonly kind: PrivacyRetentionExceptionKind;
    readonly category: PrivacyDataCategory;
    readonly subjectId?: UserId;
    readonly privacyRequestId?: RequestId;
    readonly reference: string;
    readonly startsAt: number;
    readonly expiresAt?: number;
    readonly createdBy: UserId;
    readonly createdAt: number;
  }): Promise<
    | { readonly status: "created"; readonly exceptionId: ExceptionId }
    | { readonly status: "invalid_reference" }
  >;
  liftException(input: {
    readonly exceptionId: ExceptionId;
    readonly liftedBy: UserId;
    readonly liftedAt: number;
    readonly liftReason: string;
  }): Promise<
    | { readonly status: "lifted" | "already_lifted" }
    | { readonly status: "not_found" | "invalid_reference" }
  >;
  listActiveForCategory(
    category: PrivacyDataCategory,
    now: number,
  ): Promise<
    readonly {
      readonly id: ExceptionId;
      readonly subjectId?: UserId;
      readonly category: PrivacyDataCategory;
      readonly kind: PrivacyRetentionExceptionKind;
      readonly startsAt: number;
      readonly expiresAt?: number;
      readonly liftedAt?: number;
    }[]
  >;
  listActiveForSubject(
    subjectId: UserId,
    now: number,
  ): Promise<
    readonly {
      readonly id: ExceptionId;
      readonly subjectId?: UserId;
      readonly category: PrivacyDataCategory;
      readonly kind: PrivacyRetentionExceptionKind;
      readonly startsAt: number;
      readonly expiresAt?: number;
      readonly liftedAt?: number;
    }[]
  >;
}

export interface RetentionDeps<
  UserId extends string,
  RuleId extends string,
  ExceptionId extends string,
  RequestId extends string = string,
> {
  readonly profiles: PrivacyProfileReader<UserId>;
  readonly store: PrivacyRetentionStore<UserId, RuleId, ExceptionId, RequestId>;
  readonly now: () => number;
}

export interface RetentionReaderDeps<UserId extends string, ExceptionId extends string> {
  readonly profiles: PrivacyProfileReader<UserId>;
  readonly reader: PrivacyRetentionReader<UserId, ExceptionId>;
  readonly now: () => number;
}

function denied<T>(): ApiResult<T> {
  return errResult(unauthorizedError());
}

/** Regla vigente de una categoría, sin quién la cambió. */
export interface RetentionRuleView {
  readonly category: PrivacyDataCategory;
  readonly retentionDays?: number;
  readonly disposition: PrivacyRetentionDisposition;
  readonly legalBasisNote?: string;
  readonly updatedAt: number;
}

/** Lectura de las reglas registradas, a lo sumo una por categoría. */
export interface PrivacyRetentionRuleReader {
  listRules(): Promise<readonly RetentionRuleView[]>;
}

/**
 * Reglas de conservación registradas, para que el Administrador vea qué
 * configuró antes de cambiarlo. Una categoría sin regla no aparece: no hay
 * plazos por defecto (ADR-0003).
 */
export async function listRetentionRulesUseCase<UserId extends string>(
  deps: {
    readonly profiles: PrivacyProfileReader<UserId>;
    readonly rules: PrivacyRetentionRuleReader;
  },
  input: { readonly tokenIdentifier: string | null },
): Promise<ApiResult<readonly RetentionRuleView[]>> {
  const profile = await deps.profiles.findProfile(input.tokenIdentifier);
  if (profile === null || !canRespondToPrivacyRequest(profile)) return denied();
  return okResult(await deps.rules.listRules());
}

export async function upsertRetentionRuleUseCase<
  UserId extends string,
  RuleId extends string,
  ExceptionId extends string,
  RequestId extends string = string,
>(
  deps: RetentionDeps<UserId, RuleId, ExceptionId, RequestId>,
  input: {
    readonly tokenIdentifier: string | null;
    readonly category: PrivacyDataCategory;
    readonly retentionDays?: number;
    readonly disposition: PrivacyRetentionDisposition;
    readonly legalBasisNote?: string;
  },
): Promise<ApiResult<RetentionRuleSummary<RuleId>>> {
  const profile = await deps.profiles.findProfile(input.tokenIdentifier);
  if (profile === null || !canRespondToPrivacyRequest(profile)) return denied();
  const result = await deps.store.upsertRule({
    category: input.category,
    retentionDays: input.retentionDays,
    disposition: input.disposition,
    legalBasisNote: input.legalBasisNote,
    updatedBy: profile._id,
    updatedAt: deps.now(),
  });
  if (result.status !== "saved") return denied();
  return okResult({ ruleId: result.ruleId });
}

export async function createRetentionExceptionUseCase<
  UserId extends string,
  RuleId extends string,
  ExceptionId extends string,
  RequestId extends string = string,
>(
  deps: RetentionDeps<UserId, RuleId, ExceptionId, RequestId>,
  input: {
    readonly tokenIdentifier: string | null;
    readonly kind: PrivacyRetentionExceptionKind;
    readonly category: PrivacyDataCategory;
    readonly subjectId?: UserId;
    readonly privacyRequestId?: RequestId;
    readonly reference: string;
    readonly startsAt: number;
    readonly expiresAt?: number;
  },
): Promise<ApiResult<RetentionExceptionSummary<ExceptionId>>> {
  const profile = await deps.profiles.findProfile(input.tokenIdentifier);
  if (profile === null || !canRespondToPrivacyRequest(profile)) return denied();
  const result = await deps.store.createException({
    kind: input.kind,
    category: input.category,
    subjectId: input.subjectId,
    privacyRequestId: input.privacyRequestId,
    reference: input.reference,
    startsAt: input.startsAt,
    expiresAt: input.expiresAt,
    createdBy: profile._id,
    createdAt: deps.now(),
  });
  if (result.status !== "created") return denied();
  return okResult({ exceptionId: result.exceptionId });
}

export async function liftRetentionExceptionUseCase<
  UserId extends string,
  RuleId extends string,
  ExceptionId extends string,
  RequestId extends string = string,
>(
  deps: RetentionDeps<UserId, RuleId, ExceptionId, RequestId>,
  input: {
    readonly tokenIdentifier: string | null;
    readonly exceptionId: ExceptionId;
    readonly liftReason: string;
  },
): Promise<ApiResult<RetentionExceptionSummary<ExceptionId>>> {
  const profile = await deps.profiles.findProfile(input.tokenIdentifier);
  if (profile === null || !canRespondToPrivacyRequest(profile)) return denied();
  const result = await deps.store.liftException({
    exceptionId: input.exceptionId,
    liftedBy: profile._id,
    liftedAt: deps.now(),
    liftReason: input.liftReason,
  });
  if (result.status !== "lifted" && result.status !== "already_lifted") return denied();
  return okResult({ exceptionId: input.exceptionId });
}

export async function listActiveRetentionExceptionsUseCase<
  UserId extends string,
  ExceptionId extends string,
>(
  deps: RetentionReaderDeps<UserId, ExceptionId>,
  input: {
    readonly tokenIdentifier: string | null;
    readonly category: PrivacyDataCategory;
    readonly subjectId?: UserId;
    readonly now: number;
  },
): Promise<
  ApiResult<
    {
      readonly id: ExceptionId;
      readonly subjectId?: UserId;
      readonly category: PrivacyDataCategory;
      readonly kind: PrivacyRetentionExceptionKind;
      readonly startsAt: number;
      readonly expiresAt?: number;
      readonly liftedAt?: number;
    }[]
  >
> {
  const profile = await deps.profiles.findProfile(input.tokenIdentifier);
  if (profile === null || !canRespondToPrivacyRequest(profile)) return denied();
  const subjectExceptions =
    input.subjectId !== undefined
      ? await deps.reader.listActiveForSubject(input.subjectId, input.now)
      : [];
  const categoryExceptions = await deps.reader.listActiveForCategory(input.category, input.now);
  const filteredSubject = subjectExceptions.filter((e) => e.category === input.category);
  const categoryWide = categoryExceptions.filter((e) => e.subjectId === undefined);
  const merged = [...categoryWide, ...filteredSubject];
  return okResult(merged);
}
