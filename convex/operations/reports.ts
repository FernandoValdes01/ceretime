import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { recordOperationAudit } from "../application/audit/recorder";
import type {
  ReportActorReader,
  ReportExportRecorder,
  ReportSamplesReader,
  ReportSettingsReader,
  ReportSettingsWriter,
} from "../application/reports/ports";
import {
  exportAggregateReportUseCase,
  updateMinimumGroupSizeUseCase,
} from "../application/reports/use_cases";
import { AGENDA_TIME_ZONE } from "../domain/availability/availability";
import { findProfileByTokenIdentifier } from "../infrastructure/accounts/repository";
import { auditActorReader, auditEventRecorder } from "../infrastructure/audit/repository";
import {
  readBoundedAppointmentSamples,
  readBoundedRequestSamples,
  readMinimumGroupSize,
  recordReportExport,
  saveMinimumGroupSizeWithAudit,
} from "../infrastructure/reports/repository";
import {
  aggregateCountCellValidator,
  appointmentStatusUnion,
  reportContractVersionLiteral,
  reportExportFormatUnion,
  reportModalityFilterUnion,
  reportSuppressionReasonUnion,
  requestStatusUnion,
} from "../infrastructure/validators";

/**
 * Operaciones internas de escritura de reportes agregados (TI2-175, TI2-176).
 *
 * Devuelven `ApiResult` en lugar de lanzar `ConvexError` para que las acciones
 * públicas de `presentation/reports.ts` persistan todo rechazo (`denied`) en
 * una transacción propia antes de responder `unauthorized`.
 */

const apiErrorValidator = v.object({
  code: v.string(),
  message: v.string(),
});

const waitTimeSummaryValidator = v.union(
  v.object({ status: v.literal("empty") }),
  v.object({
    status: v.literal("suppressed"),
    reason: reportSuppressionReasonUnion,
  }),
  v.object({
    status: v.literal("visible"),
    sampleCount: v.number(),
    averageHours: v.number(),
    medianHours: v.number(),
  }),
);

export const aggregateReportValidator = v.object({
  metadata: v.object({
    version: reportContractVersionLiteral,
    timeZone: v.literal(AGENDA_TIME_ZONE),
    periodFrom: v.string(),
    periodTo: v.string(),
    modalityFilter: reportModalityFilterUnion,
    minimumGroupSize: v.number(),
    scanLimit: v.number(),
    truncated: v.boolean(),
    calculationNote: v.string(),
  }),
  requests: v.object({
    rows: v.array(
      v.object({
        status: requestStatusUnion,
        cell: aggregateCountCellValidator,
      }),
    ),
    total: aggregateCountCellValidator,
  }),
  waitTime: waitTimeSummaryValidator,
  appointments: v.object({
    rows: v.array(
      v.object({
        status: appointmentStatusUnion,
        inPerson: aggregateCountCellValidator,
        online: aggregateCountCellValidator,
        total: aggregateCountCellValidator,
      }),
    ),
    columnTotals: v.object({
      inPerson: aggregateCountCellValidator,
      online: aggregateCountCellValidator,
    }),
    total: aggregateCountCellValidator,
    cancellationsTotal: aggregateCountCellValidator,
    noShowsTotal: aggregateCountCellValidator,
  }),
});

export const exportAggregateReportDataValidator = v.object({
  exportId: v.id("reportExports"),
  exportedAt: v.number(),
  format: reportExportFormatUnion,
  fileName: v.string(),
  content: v.string(),
  report: aggregateReportValidator,
});

export const updateMinimumGroupSizeDataValidator = v.object({
  previousThreshold: v.number(),
  newThreshold: v.number(),
  auditEventId: v.union(v.id("reportThresholdChanges"), v.null()),
});

function reportActorReader(ctx: MutationCtx): ReportActorReader<Id<"users">> {
  return {
    findByTokenIdentifier: async (tokenIdentifier) => {
      const profile = await findProfileByTokenIdentifier(ctx, tokenIdentifier);
      if (profile === null) return null;
      return {
        id: profile._id,
        role: profile.role,
        institutionalStatus: profile.institutionalStatus,
        accountStatus: profile.accountStatus,
      };
    },
  };
}

function reportSettingsReader(ctx: MutationCtx): ReportSettingsReader {
  return { readMinimumGroupSize: () => readMinimumGroupSize(ctx) };
}

function reportSettingsWriter(
  ctx: MutationCtx,
): ReportSettingsWriter<Id<"users">, Id<"reportThresholdChanges">> {
  return {
    readMinimumGroupSize: () => readMinimumGroupSize(ctx),
    saveMinimumGroupSizeWithAudit: (input) => saveMinimumGroupSizeWithAudit(ctx, input),
  };
}

function reportSamplesReader(ctx: MutationCtx): ReportSamplesReader {
  return {
    readRequestSamples: (input) => readBoundedRequestSamples(ctx, input),
    readAppointmentSamples: (input) => readBoundedAppointmentSamples(ctx, input),
  };
}

function reportExportRecorder(
  ctx: MutationCtx,
): ReportExportRecorder<Id<"users">, Id<"reportExports">> {
  return {
    recordExport: (input) => recordReportExport(ctx, input),
  };
}

/** Ejecuta la exportación del reporte agregado y audita el éxito en la misma transacción. */
export const exportAggregateReport = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    from: v.string(),
    to: v.string(),
    modality: v.optional(reportModalityFilterUnion),
    format: reportExportFormatUnion,
  },
  returns: v.union(
    v.object({ status: v.literal("ok"), data: exportAggregateReportDataValidator }),
    v.object({ status: v.literal("error"), error: apiErrorValidator }),
  ),
  handler: async (ctx, args) => {
    const result = await exportAggregateReportUseCase(
      {
        actors: reportActorReader(ctx),
        settings: reportSettingsReader(ctx),
        samples: reportSamplesReader(ctx),
        exports: reportExportRecorder(ctx),
        now: Date.now,
      },
      {
        tokenIdentifier: args.tokenIdentifier,
        from: args.from,
        to: args.to,
        modality: args.modality,
        format: args.format,
      },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "report:exported",
          resourceType: "report",
          resourceId: result.data.exportId,
          result: "succeeded",
          occurredAt: result.data.exportedAt,
        },
      );
    }
    return result;
  },
});

/** Actualiza el tamaño mínimo de grupo (>= 5) y audita el cambio en la misma transacción. */
export const updateMinimumGroupSize = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    minimumGroupSize: v.number(),
  },
  returns: v.union(
    v.object({ status: v.literal("ok"), data: updateMinimumGroupSizeDataValidator }),
    v.object({ status: v.literal("error"), error: apiErrorValidator }),
  ),
  handler: async (ctx, args) => {
    const result = await updateMinimumGroupSizeUseCase(
      {
        actors: reportActorReader(ctx),
        settings: reportSettingsWriter(ctx),
        now: Date.now,
      },
      {
        tokenIdentifier: args.tokenIdentifier,
        minimumGroupSize: args.minimumGroupSize,
      },
    );
    if (result.status === "ok" && result.data.auditEventId !== null) {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "report:threshold_updated",
          resourceType: "report",
          resourceId: result.data.auditEventId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});
