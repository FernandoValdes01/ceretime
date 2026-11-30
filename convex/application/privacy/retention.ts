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

export interface RetentionRuleSummary {
  readonly ruleId: string;
}

export interface RetentionExceptionSummary {
  readonly exceptionId: string;
}

export interface PrivacyRetentionStore<UserId extends string> {
  upsertRule(input: {
    readonly category: PrivacyDataCategory;
    readonly retentionDays?: number;
    readonly disposition: PrivacyRetentionDisposition;
    readonly legalBasisNote?: string;
    readonly updatedBy: UserId;
    readonly updatedAt: number;
  }): Promise<
    { readonly status: "saved"; readonly ruleId: string } | { readonly status: "invalid_reference" }
  >;
  createException(input: {
    readonly kind: PrivacyRetentionExceptionKind;
    readonly category: PrivacyDataCategory;
    readonly subjectId?: string;
    readonly privacyRequestId?: string;
    readonly reference: string;
    readonly startsAt: number;
    readonly expiresAt?: number;
    readonly createdBy: UserId;
    readonly createdAt: number;
  }): Promise<
    | { readonly status: "created"; readonly exceptionId: string }
    | { readonly status: "invalid_reference" }
  >;
  liftException(input: {
    readonly exceptionId: string;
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
      readonly id: string;
      readonly subjectId?: string;
      readonly category: PrivacyDataCategory;
      readonly kind: PrivacyRetentionExceptionKind;
      readonly startsAt: number;
      readonly expiresAt?: number;
      readonly liftedAt?: number;
    }[]
  >;
  listActiveForSubject(
    subjectId: string,
    now: number,
  ): Promise<
    readonly {
      readonly id: string;
      readonly subjectId?: string;
      readonly category: PrivacyDataCategory;
      readonly kind: PrivacyRetentionExceptionKind;
      readonly startsAt: number;
      readonly expiresAt?: number;
      readonly liftedAt?: number;
    }[]
  >;
}

export interface RetentionDeps<UserId extends string> {
  readonly profiles: PrivacyProfileReader<UserId>;
  readonly store: PrivacyRetentionStore<UserId>;
  readonly now: () => number;
}

function denied<T>(): ApiResult<T> {
  return errResult(unauthorizedError());
}

export async function upsertRetentionRuleUseCase<UserId extends string>(
  deps: RetentionDeps<UserId>,
  input: {
    readonly tokenIdentifier: string | null;
    readonly category: PrivacyDataCategory;
    readonly retentionDays?: number;
    readonly disposition: PrivacyRetentionDisposition;
    readonly legalBasisNote?: string;
  },
): Promise<ApiResult<RetentionRuleSummary>> {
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

export async function createRetentionExceptionUseCase<UserId extends string>(
  deps: RetentionDeps<UserId>,
  input: {
    readonly tokenIdentifier: string | null;
    readonly kind: PrivacyRetentionExceptionKind;
    readonly category: PrivacyDataCategory;
    readonly subjectId?: string;
    readonly privacyRequestId?: string;
    readonly reference: string;
    readonly startsAt: number;
    readonly expiresAt?: number;
  },
): Promise<ApiResult<RetentionExceptionSummary>> {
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

export async function liftRetentionExceptionUseCase<UserId extends string>(
  deps: RetentionDeps<UserId>,
  input: {
    readonly tokenIdentifier: string | null;
    readonly exceptionId: string;
    readonly liftReason: string;
  },
): Promise<ApiResult<RetentionExceptionSummary>> {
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

export async function listActiveRetentionExceptionsUseCase<UserId extends string>(
  deps: RetentionDeps<UserId>,
  input: {
    readonly tokenIdentifier: string | null;
    readonly category: PrivacyDataCategory;
    readonly subjectId?: string;
    readonly now: number;
  },
): Promise<
  ApiResult<
    {
      readonly id: string;
      readonly subjectId?: string;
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
      ? await deps.store.listActiveForSubject(input.subjectId, input.now)
      : [];
  const categoryExceptions = await deps.store.listActiveForCategory(input.category, input.now);
  const filteredSubject = subjectExceptions.filter((e) => e.category === input.category);
  const categoryWide = categoryExceptions.filter((e) => e.subjectId === undefined);
  const merged = [...categoryWide, ...filteredSubject];
  return okResult(merged);
}
