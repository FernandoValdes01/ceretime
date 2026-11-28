/**
 * Reglas puras de reportes agregados, umbral de grupo mínimo y supresión
 * complementaria (TI2-175, ADR-0004).
 *
 * Dominio puro: no importa Convex, React ni Expo y no lee el reloj. Toda la
 * lógica de agregación, supresión primaria, supresión complementaria y
 * generación de exportaciones (CSV/JSON) vive aquí para garantizar que la
 * pantalla y cada exportación produzcan exactamente los mismos valores,
 * celdas suprimidas y metadatos de cálculo.
 *
 * Nunca incluye nombres, correos, notas internas, necesidades de acceso ni
 * identificadores de personas.
 */

import { AGENDA_TIME_ZONE, MODALITY_VALUES, isValidCivilDate } from "../availability/availability";
import { APPOINTMENT_STATUS_VALUES, type AppointmentStatus } from "../appointments/appointment";
import { REQUEST_STATES, type RequestState } from "../requests/state";

type ReportAppointmentModality = (typeof MODALITY_VALUES)[number];

/** Versión del contrato de reportes agregados. */
export const REPORT_CONTRACT_VERSION = 1 as const;

/** Tamaño mínimo de grupo por defecto e invariante inferior (ADR-0004). */
export const DEFAULT_MINIMUM_GROUP_SIZE = 5 as const;

/** Límite superior razonable para el umbral configurable. */
export const MAX_MINIMUM_GROUP_SIZE = 500 as const;

/** Rango máximo de días civiles que una consulta de reporte puede abarcar. */
export const MAX_REPORT_PERIOD_DAYS = 366 as const;

/** Tope de filas leídas por tabla en cada consulta limitada del reporte. */
export const REPORT_SCAN_LIMIT = 500 as const;

/** Formatos de exportación soportados. */
export const REPORT_EXPORT_FORMAT_VALUES = ["csv", "json"] as const;
export type ReportExportFormat = (typeof REPORT_EXPORT_FORMAT_VALUES)[number];

/** Filtro de modalidad para indicadores de atenciones. */
export const REPORT_MODALITY_FILTER_VALUES = ["all", "inPerson", "online"] as const;
export type ReportModalityFilter = (typeof REPORT_MODALITY_FILTER_VALUES)[number];

/** Motivo de supresión de una celda o indicador agregado. */
export const REPORT_SUPPRESSION_REASON_VALUES = ["below_threshold", "complementary"] as const;
export type ReportSuppressionReason = (typeof REPORT_SUPPRESSION_REASON_VALUES)[number];

/** Estados de atención que representan cancelaciones. */
export const CANCELLATION_APPOINTMENT_STATUSES: ReadonlySet<AppointmentStatus> = new Set([
  "cancelled_by_student",
  "cancelled_by_cereti",
]);

/** Estados de atención que representan inasistencias. */
export const NO_SHOW_APPOINTMENT_STATUSES: ReadonlySet<AppointmentStatus> = new Set([
  "no_show",
  "no_show_justified",
  "no_show_unjustified",
]);

/** Celda agregada: visible con su conteo o suprimida con su motivo. */
export type AggregateCountCell =
  | { readonly suppressed: false; readonly count: number }
  | { readonly suppressed: true; readonly reason: ReportSuppressionReason };

/** Fila de una tabla unidimensional (ej. solicitudes por estado). */
export type RequestStatusReportRow = {
  readonly status: RequestState;
  readonly cell: AggregateCountCell;
};

/** Indicador de tiempos de espera de solicitudes (desde creación hasta primera revisión). */
export type WaitTimeSummary =
  | { readonly status: "empty" }
  | {
      readonly status: "suppressed";
      readonly reason: ReportSuppressionReason;
    }
  | {
      readonly status: "visible";
      readonly sampleCount: number;
      readonly averageHours: number;
      readonly medianHours: number;
    };

/** Fila de la tabla cruzada de atenciones por estado y modalidad. */
export type AppointmentMatrixRow = {
  readonly status: AppointmentStatus;
  readonly inPerson: AggregateCountCell;
  readonly online: AggregateCountCell;
  readonly total: AggregateCountCell;
};

/** Filtros normalizados del reporte agregado. */
export type AggregateReportFilters = {
  readonly from: string;
  readonly to: string;
  readonly modality: ReportModalityFilter;
};

/** Metadatos de cálculo compartidos entre pantalla y exportación. */
export type AggregateReportMetadata = {
  readonly version: typeof REPORT_CONTRACT_VERSION;
  readonly timeZone: typeof AGENDA_TIME_ZONE;
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly modalityFilter: ReportModalityFilter;
  readonly minimumGroupSize: number;
  readonly scanLimit: number;
  readonly truncated: boolean;
  readonly calculationNote: string;
};

/** Reporte agregado completo entregado por el backend y reutilizado en exportaciones. */
export type AggregateReport = {
  readonly metadata: AggregateReportMetadata;
  readonly requests: {
    readonly rows: RequestStatusReportRow[];
    readonly total: AggregateCountCell;
  };
  readonly waitTime: WaitTimeSummary;
  readonly appointments: {
    readonly rows: AppointmentMatrixRow[];
    readonly columnTotals: {
      readonly inPerson: AggregateCountCell;
      readonly online: AggregateCountCell;
    };
    readonly total: AggregateCountCell;
    readonly cancellationsTotal: AggregateCountCell;
    readonly noShowsTotal: AggregateCountCell;
  };
};

/** Datos mínimos de entrada para calcular el reporte agregado (sin datos personales). */
export type ReportRequestSample = {
  readonly status: RequestState;
  readonly createdAt: number;
  readonly firstResponseAt: number | null;
};

export type ReportAppointmentSample = {
  readonly status: AppointmentStatus;
  readonly modality: ReportAppointmentModality;
};

export type BuildAggregateReportInput = {
  readonly filters: AggregateReportFilters;
  readonly minimumGroupSize: number;
  readonly truncated: boolean;
  readonly requests: readonly ReportRequestSample[];
  readonly appointments: readonly ReportAppointmentSample[];
};

export type ThresholdValidationResult =
  | { readonly ok: true; readonly value: number }
  | { readonly ok: false; readonly message: string };

/**
 * Valida el umbral de grupo mínimo (ADR-0004): debe ser un entero mayor o igual
 * a 5 y dentro del límite superior permitido. Nunca se permite bajar de 5.
 */
export function validateMinimumGroupSize(value: number): ThresholdValidationResult {
  if (!Number.isInteger(value) || value < DEFAULT_MINIMUM_GROUP_SIZE) {
    return {
      ok: false,
      message: `El tamaño mínimo de grupo debe ser un número entero mayor o igual a ${DEFAULT_MINIMUM_GROUP_SIZE}.`,
    };
  }
  if (value > MAX_MINIMUM_GROUP_SIZE) {
    return {
      ok: false,
      message: `El tamaño mínimo de grupo no puede superar ${MAX_MINIMUM_GROUP_SIZE}.`,
    };
  }
  return { ok: true, value };
}

export type ReportFiltersValidationResult =
  | { readonly ok: true; readonly filters: AggregateReportFilters }
  | { readonly ok: false; readonly message: string };

function civilDateToDayNumber(date: string): number {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/** Valida periodo civil (`YYYY-MM-DD`) y filtro de modalidad del reporte. */
export function validateReportFilters(input: {
  readonly from: string;
  readonly to: string;
  readonly modality?: ReportModalityFilter;
}): ReportFiltersValidationResult {
  const from = input.from.trim();
  const to = input.to.trim();
  if (!isValidCivilDate(from) || !isValidCivilDate(to)) {
    return {
      ok: false,
      message: "Indica un periodo válido con fechas reales en formato AAAA-MM-DD.",
    };
  }
  const startDay = civilDateToDayNumber(from);
  const endDay = civilDateToDayNumber(to);
  if (endDay < startDay) {
    return {
      ok: false,
      message: "La fecha de término del periodo no puede ser anterior a la fecha de inicio.",
    };
  }
  const daySpan = endDay - startDay + 1;
  if (daySpan > MAX_REPORT_PERIOD_DAYS) {
    return {
      ok: false,
      message: `El periodo consultado no puede superar ${MAX_REPORT_PERIOD_DAYS} días.`,
    };
  }
  const modality: ReportModalityFilter = input.modality ?? "all";
  if (!(REPORT_MODALITY_FILTER_VALUES as readonly string[]).includes(modality)) {
    return {
      ok: false,
      message: "La modalidad seleccionada no es válida.",
    };
  }
  return { ok: true, filters: { from, to, modality } };
}

/** Supresión primaria de una celda individual: oculta si `0 < count < threshold`. */
export function suppressSingleCount(count: number, threshold: number): AggregateCountCell {
  if (count > 0 && count < threshold) {
    return { suppressed: true, reason: "below_threshold" };
  }
  return { suppressed: false, count };
}

/**
 * Aplica supresión primaria y complementaria sobre un vector de conteos con su
 * total. Si exactamente una celda quedó suprimida y el total es visible, oculta
 * también la menor celda visible (> 0) o el total si no hay otra celda visible
 * positiva, evitando que el valor oculto se deduzca por resta.
 */
export function suppressVectorWithTotal(
  counts: readonly number[],
  threshold: number,
): { readonly cells: readonly AggregateCountCell[]; readonly total: AggregateCountCell } {
  const cells: AggregateCountCell[] = counts.map((count) => suppressSingleCount(count, threshold));
  const rawTotal = counts.reduce((sum, count) => sum + count, 0);
  let total: AggregateCountCell = suppressSingleCount(rawTotal, threshold);

  const suppressedIndices = cells
    .map((cell, index) => (cell.suppressed ? index : -1))
    .filter((index) => index !== -1);

  if (suppressedIndices.length === 1 && !total.suppressed) {
    const complementaryIndex = findSmallestPositiveVisibleIndex(cells);
    if (complementaryIndex !== -1) {
      cells[complementaryIndex] = { suppressed: true, reason: "complementary" };
    } else {
      total = { suppressed: true, reason: "complementary" };
    }
  }

  return { cells, total };
}

function findSmallestPositiveVisibleIndex(cells: readonly AggregateCountCell[]): number {
  let bestIndex = -1;
  let bestCount = Number.POSITIVE_INFINITY;
  for (let index = 0; index < cells.length; index += 1) {
    const cell = cells[index];
    if (cell !== undefined && !cell.suppressed && cell.count > 0 && cell.count < bestCount) {
      bestCount = cell.count;
      bestIndex = index;
    }
  }
  return bestIndex;
}

function findSmallestPositiveVisibleIndexIn(
  cells: readonly AggregateCountCell[],
  indices: readonly number[],
): number {
  let bestIndex = -1;
  let bestCount = Number.POSITIVE_INFINITY;
  for (const index of indices) {
    const cell = cells[index];
    if (cell !== undefined && !cell.suppressed && cell.count > 0 && cell.count < bestCount) {
      bestCount = cell.count;
      bestIndex = index;
    }
  }
  return bestIndex;
}

type AdditiveSuppressionEquation = {
  readonly parts: readonly number[];
  readonly total: number;
  readonly preferTotalOnSinglePart?: boolean;
};

/**
 * Resuelve la supresión complementaria hasta punto fijo sobre un conjunto de
 * ecuaciones aditivas (`sum(parts) = total`). Garantiza que ninguna ecuación
 * quede con exactamente una variable suprimida: ni una parte oculta frente a
 * un total visible, ni un total oculto frente a todas sus partes visibles.
 */
function resolveAdditiveEquations(
  cells: AggregateCountCell[],
  equations: readonly AdditiveSuppressionEquation[],
): void {
  let changed = true;
  while (changed) {
    changed = false;
    for (const equation of equations) {
      const totalCell = cells[equation.total];
      if (totalCell === undefined) continue;
      let suppressedParts = 0;
      for (const index of equation.parts) {
        if (cells[index]?.suppressed) {
          suppressedParts += 1;
        }
      }

      if (!totalCell.suppressed && suppressedParts === 1) {
        if (equation.preferTotalOnSinglePart) {
          cells[equation.total] = { suppressed: true, reason: "complementary" };
        } else {
          const target = findSmallestPositiveVisibleIndexIn(cells, equation.parts);
          if (target !== -1) {
            cells[target] = { suppressed: true, reason: "complementary" };
          } else {
            cells[equation.total] = { suppressed: true, reason: "complementary" };
          }
        }
        changed = true;
      } else if (totalCell.suppressed && suppressedParts === 0) {
        const target = findSmallestPositiveVisibleIndexIn(cells, equation.parts);
        if (target !== -1) {
          cells[target] = { suppressed: true, reason: "complementary" };
          changed = true;
        }
      }
    }
  }
}

/**
 * Aplica supresión primaria y complementaria en una tabla bidimensional
 * (filas × columnas) con totales de fila, totales de columna y total general.
 *
 * Itera hasta alcanzar un punto fijo en el que ninguna fila, columna ni vector
 * de totales deja exactamente una celda suprimida frente a un total visible,
 * ni un total suprimido que pueda deducirse desde sus partes visibles.
 */
export function suppressMatrixWithTotals(
  matrix: readonly (readonly number[])[],
  threshold: number,
): {
  readonly cells: readonly (readonly AggregateCountCell[])[];
  readonly rowTotals: readonly AggregateCountCell[];
  readonly columnTotals: readonly AggregateCountCell[];
  readonly grandTotal: AggregateCountCell;
} {
  const rowCount = matrix.length;
  const colCount = matrix[0]?.length ?? 0;
  const cellOffset = 0;
  const rowTotalOffset = rowCount * colCount;
  const colTotalOffset = rowTotalOffset + rowCount;
  const grandTotalIndex = colTotalOffset + colCount;

  const rawValues = Array.from({ length: grandTotalIndex + 1 }, () => 0);
  for (let r = 0; r < rowCount; r += 1) {
    let rowSum = 0;
    for (let c = 0; c < colCount; c += 1) {
      const value = matrix[r]?.[c] ?? 0;
      rawValues[cellOffset + r * colCount + c] = value;
      rowSum += value;
      rawValues[colTotalOffset + c] = (rawValues[colTotalOffset + c] ?? 0) + value;
    }
    rawValues[rowTotalOffset + r] = rowSum;
    rawValues[grandTotalIndex] = (rawValues[grandTotalIndex] ?? 0) + rowSum;
  }

  const flatCells = rawValues.map((value) => suppressSingleCount(value, threshold));
  const equations: AdditiveSuppressionEquation[] = [];

  for (let r = 0; r < rowCount; r += 1) {
    equations.push({
      parts: Array.from({ length: colCount }, (_, c) => cellOffset + r * colCount + c),
      total: rowTotalOffset + r,
    });
  }
  for (let c = 0; c < colCount; c += 1) {
    equations.push({
      parts: Array.from({ length: rowCount }, (_, r) => cellOffset + r * colCount + c),
      total: colTotalOffset + c,
    });
  }
  equations.push({
    parts: Array.from({ length: rowCount }, (_, r) => rowTotalOffset + r),
    total: grandTotalIndex,
  });
  equations.push({
    parts: Array.from({ length: colCount }, (_, c) => colTotalOffset + c),
    total: grandTotalIndex,
  });

  resolveAdditiveEquations(flatCells, equations);

  const cells: AggregateCountCell[][] = Array.from({ length: rowCount }, (_, r) =>
    Array.from({ length: colCount }, (_, c) => flatCells[cellOffset + r * colCount + c]!),
  );
  const rowTotals = Array.from({ length: rowCount }, (_, r) => flatCells[rowTotalOffset + r]!);
  const columnTotals = Array.from({ length: colCount }, (_, c) => flatCells[colTotalOffset + c]!);
  const grandTotal = flatCells[grandTotalIndex]!;

  return { cells, rowTotals, columnTotals, grandTotal };
}

function roundToOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Calcula el resumen de tiempos de espera en horas, sujeto al umbral mínimo. */
export function computeWaitTimeSummary(
  requests: readonly ReportRequestSample[],
  threshold: number,
): WaitTimeSummary {
  const durationsHours: number[] = [];
  for (const request of requests) {
    if (request.firstResponseAt !== null && request.firstResponseAt >= request.createdAt) {
      durationsHours.push((request.firstResponseAt - request.createdAt) / 3_600_000);
    }
  }
  if (durationsHours.length === 0) {
    return { status: "empty" };
  }
  if (durationsHours.length < threshold) {
    return { status: "suppressed", reason: "below_threshold" };
  }
  durationsHours.sort((a, b) => a - b);
  const sum = durationsHours.reduce((acc, value) => acc + value, 0);
  const averageHours = roundToOneDecimal(sum / durationsHours.length);
  const mid = Math.floor(durationsHours.length / 2);
  const rawMedian =
    durationsHours.length % 2 === 1
      ? (durationsHours[mid] ?? 0)
      : ((durationsHours[mid - 1] ?? 0) + (durationsHours[mid] ?? 0)) / 2;
  return {
    status: "visible",
    sampleCount: durationsHours.length,
    averageHours,
    medianHours: roundToOneDecimal(rawMedian),
  };
}

/** Nota de cálculo fija que acompaña pantalla y exportaciones. */
export function buildCalculationNote(minimumGroupSize: number): string {
  return (
    `Conteos agregados en zona horaria ${AGENDA_TIME_ZONE}. ` +
    `Umbral mínimo de grupo: ${minimumGroupSize}. ` +
    `Toda celda positiva menor al umbral se oculta (supresión primaria) y, cuando queda una sola celda oculta frente a un total visible, se oculta otra celda o el total (supresión complementaria). ` +
    `El filtro de modalidad aplica a las atenciones del periodo; las solicitudes y el tiempo de espera abarcan todo el periodo seleccionado. ` +
    `El tiempo de espera mide horas desde la creación de la solicitud hasta la primera transición registrada.`
  );
}

/**
 * Resuelve la matriz de atenciones (estado × modalidad) junto con los
 * subtotales derivados de cancelaciones e inasistencias dentro del mismo punto
 * fijo de supresión complementaria. Así se evita revelar grupos menores al
 * umbral o totales ocultos al comparar filtros de modalidad (`all`, `inPerson`
 * y `online`) o al restar subtotales del total general.
 */
function suppressAppointmentsWithSubtotals(
  matrix: readonly (readonly number[])[],
  threshold: number,
): {
  readonly cells: readonly (readonly AggregateCountCell[])[];
  readonly rowTotals: readonly AggregateCountCell[];
  readonly columnTotals: readonly AggregateCountCell[];
  readonly grandTotal: AggregateCountCell;
  readonly cancellations: {
    readonly inPerson: AggregateCountCell;
    readonly online: AggregateCountCell;
    readonly all: AggregateCountCell;
  };
  readonly noShows: {
    readonly inPerson: AggregateCountCell;
    readonly online: AggregateCountCell;
    readonly all: AggregateCountCell;
  };
} {
  const rowCount = APPOINTMENT_STATUS_VALUES.length;
  const colCount = 2;
  const cellIndex = (r: number, c: number) => r * colCount + c;
  const rowTotalOffset = rowCount * colCount;
  const rowTotalIndex = (r: number) => rowTotalOffset + r;
  const colTotalOffset = rowTotalOffset + rowCount;
  const colTotalIndex = (c: number) => colTotalOffset + c;
  const grandTotalIndex = colTotalOffset + colCount;
  const cancelOffset = grandTotalIndex + 1; // [inPerson, online, all]
  const noShowOffset = cancelOffset + 3; // [inPerson, online, all]
  const totalSlots = noShowOffset + 3;

  const cancellationRowIndices: number[] = [];
  const noShowRowIndices: number[] = [];
  const otherRowIndices: number[] = [];
  APPOINTMENT_STATUS_VALUES.forEach((status, index) => {
    if (CANCELLATION_APPOINTMENT_STATUSES.has(status)) {
      cancellationRowIndices.push(index);
    } else if (NO_SHOW_APPOINTMENT_STATUSES.has(status)) {
      noShowRowIndices.push(index);
    } else {
      otherRowIndices.push(index);
    }
  });

  const rawValues = Array.from({ length: totalSlots }, () => 0);
  for (let r = 0; r < rowCount; r += 1) {
    const inPerson = matrix[r]?.[0] ?? 0;
    const online = matrix[r]?.[1] ?? 0;
    rawValues[cellIndex(r, 0)] = inPerson;
    rawValues[cellIndex(r, 1)] = online;
    rawValues[rowTotalIndex(r)] = inPerson + online;
    rawValues[colTotalIndex(0)] = (rawValues[colTotalIndex(0)] ?? 0) + inPerson;
    rawValues[colTotalIndex(1)] = (rawValues[colTotalIndex(1)] ?? 0) + online;
  }
  rawValues[grandTotalIndex] =
    (rawValues[colTotalIndex(0)] ?? 0) + (rawValues[colTotalIndex(1)] ?? 0);

  for (let c = 0; c < colCount; c += 1) {
    rawValues[cancelOffset + c] = cancellationRowIndices.reduce(
      (sum, r) => sum + (rawValues[cellIndex(r, c)] ?? 0),
      0,
    );
    rawValues[noShowOffset + c] = noShowRowIndices.reduce(
      (sum, r) => sum + (rawValues[cellIndex(r, c)] ?? 0),
      0,
    );
  }
  rawValues[cancelOffset + 2] = (rawValues[cancelOffset] ?? 0) + (rawValues[cancelOffset + 1] ?? 0);
  rawValues[noShowOffset + 2] = (rawValues[noShowOffset] ?? 0) + (rawValues[noShowOffset + 1] ?? 0);

  const flatCells = rawValues.map((value) => suppressSingleCount(value, threshold));
  const equations: AdditiveSuppressionEquation[] = [];

  // 1. Matriz plana: filas, columnas, totales de fila y totales de columna.
  for (let r = 0; r < rowCount; r += 1) {
    equations.push({
      parts: [cellIndex(r, 0), cellIndex(r, 1)],
      total: rowTotalIndex(r),
    });
  }
  for (let c = 0; c < colCount; c += 1) {
    equations.push({
      parts: Array.from({ length: rowCount }, (_, r) => cellIndex(r, c)),
      total: colTotalIndex(c),
    });
  }
  equations.push({
    parts: Array.from({ length: rowCount }, (_, r) => rowTotalIndex(r)),
    total: grandTotalIndex,
  });
  equations.push({
    parts: [colTotalIndex(0), colTotalIndex(1)],
    total: grandTotalIndex,
  });

  // 2. Subtotales derivados entre modalidades (`inPerson + online = all`).
  equations.push({
    parts: [cancelOffset, cancelOffset + 1],
    total: cancelOffset + 2,
  });
  equations.push({
    parts: [noShowOffset, noShowOffset + 1],
    total: noShowOffset + 2,
  });

  // 3. Relación entre filas miembro y su subtotal derivado en cada vista.
  for (let c = 0; c < colCount; c += 1) {
    equations.push({
      parts: cancellationRowIndices.map((r) => cellIndex(r, c)),
      total: cancelOffset + c,
      preferTotalOnSinglePart: true,
    });
    equations.push({
      parts: noShowRowIndices.map((r) => cellIndex(r, c)),
      total: noShowOffset + c,
      preferTotalOnSinglePart: true,
    });
  }
  equations.push({
    parts: cancellationRowIndices.map((r) => rowTotalIndex(r)),
    total: cancelOffset + 2,
    preferTotalOnSinglePart: true,
  });
  equations.push({
    parts: noShowRowIndices.map((r) => rowTotalIndex(r)),
    total: noShowOffset + 2,
    preferTotalOnSinglePart: true,
  });

  // 4. Tabla colapsada y ecuaciones híbridas (subtotales + resto de filas = total).
  for (let c = 0; c < colCount; c += 1) {
    const otherCols = otherRowIndices.map((r) => cellIndex(r, c));
    const cancelCols = cancellationRowIndices.map((r) => cellIndex(r, c));
    const noShowCols = noShowRowIndices.map((r) => cellIndex(r, c));
    equations.push({
      parts: [...otherCols, cancelOffset + c, noShowOffset + c],
      total: colTotalIndex(c),
    });
    equations.push({
      parts: [...otherCols, cancelOffset + c, ...noShowCols],
      total: colTotalIndex(c),
    });
    equations.push({
      parts: [...otherCols, ...cancelCols, noShowOffset + c],
      total: colTotalIndex(c),
    });
  }
  const otherRowTotals = otherRowIndices.map((r) => rowTotalIndex(r));
  const cancelRowTotals = cancellationRowIndices.map((r) => rowTotalIndex(r));
  const noShowRowTotals = noShowRowIndices.map((r) => rowTotalIndex(r));
  equations.push({
    parts: [...otherRowTotals, cancelOffset + 2, noShowOffset + 2],
    total: grandTotalIndex,
  });
  equations.push({
    parts: [...otherRowTotals, cancelOffset + 2, ...noShowRowTotals],
    total: grandTotalIndex,
  });
  equations.push({
    parts: [...otherRowTotals, ...cancelRowTotals, noShowOffset + 2],
    total: grandTotalIndex,
  });

  resolveAdditiveEquations(flatCells, equations);

  const cells: AggregateCountCell[][] = Array.from({ length: rowCount }, (_, r) => [
    flatCells[cellIndex(r, 0)]!,
    flatCells[cellIndex(r, 1)]!,
  ]);
  const rowTotals = Array.from({ length: rowCount }, (_, r) => flatCells[rowTotalIndex(r)]!);
  const columnTotals = [flatCells[colTotalIndex(0)]!, flatCells[colTotalIndex(1)]!];

  return {
    cells,
    rowTotals,
    columnTotals,
    grandTotal: flatCells[grandTotalIndex]!,
    cancellations: {
      inPerson: flatCells[cancelOffset]!,
      online: flatCells[cancelOffset + 1]!,
      all: flatCells[cancelOffset + 2]!,
    },
    noShows: {
      inPerson: flatCells[noShowOffset]!,
      online: flatCells[noShowOffset + 1]!,
      all: flatCells[noShowOffset + 2]!,
    },
  };
}

/** Construye el reporte agregado completo desde las muestras acotadas. */
export function buildAggregateReport(input: BuildAggregateReportInput): AggregateReport {
  const { filters, minimumGroupSize, truncated, requests, appointments } = input;

  // 1. Solicitudes por estado.
  const requestCountsByState = new Map<RequestState, number>(
    REQUEST_STATES.map((state) => [state, 0]),
  );
  for (const request of requests) {
    requestCountsByState.set(request.status, (requestCountsByState.get(request.status) ?? 0) + 1);
  }
  const requestCountsVector = REQUEST_STATES.map((state) => requestCountsByState.get(state) ?? 0);
  const suppressedRequests = suppressVectorWithTotal(requestCountsVector, minimumGroupSize);
  const requestRows: RequestStatusReportRow[] = REQUEST_STATES.map((status, index) => ({
    status,
    cell: suppressedRequests.cells[index] as AggregateCountCell,
  }));

  // 2. Tiempos de espera.
  const waitTime = computeWaitTimeSummary(requests, minimumGroupSize);

  // 3. Atenciones por estado × modalidad (inPerson, online) y subtotales derivados.
  // La matriz, sus totales y los subtotales de cancelaciones e inasistencias se
  // resuelven juntos sobre ambas modalidades antes de proyectar el filtro, para
  // impedir fugas por diferencia al comparar `all`, `inPerson` y `online`.
  const appointmentMatrixRaw: number[][] = APPOINTMENT_STATUS_VALUES.map(() => [0, 0]);
  const statusIndexByValue = new Map<AppointmentStatus, number>(
    APPOINTMENT_STATUS_VALUES.map((status, index) => [status, index]),
  );

  for (const appointment of appointments) {
    const rowIdx = statusIndexByValue.get(appointment.status);
    if (rowIdx !== undefined) {
      const colIdx = appointment.modality === "inPerson" ? 0 : 1;
      const targetRow = appointmentMatrixRaw[rowIdx];
      if (targetRow !== undefined) {
        targetRow[colIdx] = (targetRow[colIdx] ?? 0) + 1;
      }
    }
  }

  const suppressedMatrix = suppressAppointmentsWithSubtotals(
    appointmentMatrixRaw,
    minimumGroupSize,
  );
  const zeroCell: AggregateCountCell = { suppressed: false, count: 0 };

  const appointmentRows: AppointmentMatrixRow[] = APPOINTMENT_STATUS_VALUES.map(
    (status, rowIdx) => {
      const rowCells = suppressedMatrix.cells[rowIdx] as readonly AggregateCountCell[];
      const inPersonCell = rowCells[0] as AggregateCountCell;
      const onlineCell = rowCells[1] as AggregateCountCell;
      const rowTotalCell = suppressedMatrix.rowTotals[rowIdx] as AggregateCountCell;
      if (filters.modality === "inPerson") {
        return {
          status,
          inPerson: inPersonCell,
          online: zeroCell,
          total: inPersonCell,
        };
      }
      if (filters.modality === "online") {
        return {
          status,
          inPerson: zeroCell,
          online: onlineCell,
          total: onlineCell,
        };
      }
      return {
        status,
        inPerson: inPersonCell,
        online: onlineCell,
        total: rowTotalCell,
      };
    },
  );

  const columnTotals =
    filters.modality === "inPerson"
      ? { inPerson: suppressedMatrix.columnTotals[0] as AggregateCountCell, online: zeroCell }
      : filters.modality === "online"
        ? { inPerson: zeroCell, online: suppressedMatrix.columnTotals[1] as AggregateCountCell }
        : {
            inPerson: suppressedMatrix.columnTotals[0] as AggregateCountCell,
            online: suppressedMatrix.columnTotals[1] as AggregateCountCell,
          };

  const appointmentsGrandTotal =
    filters.modality === "inPerson"
      ? (suppressedMatrix.columnTotals[0] as AggregateCountCell)
      : filters.modality === "online"
        ? (suppressedMatrix.columnTotals[1] as AggregateCountCell)
        : suppressedMatrix.grandTotal;

  const cancellationsTotal = suppressedMatrix.cancellations[filters.modality];
  const noShowsTotal = suppressedMatrix.noShows[filters.modality];

  return {
    metadata: {
      version: REPORT_CONTRACT_VERSION,
      timeZone: AGENDA_TIME_ZONE,
      periodFrom: filters.from,
      periodTo: filters.to,
      modalityFilter: filters.modality,
      minimumGroupSize,
      scanLimit: REPORT_SCAN_LIMIT,
      truncated,
      calculationNote: buildCalculationNote(minimumGroupSize),
    },
    requests: {
      rows: requestRows,
      total: suppressedRequests.total,
    },
    waitTime,
    appointments: {
      rows: appointmentRows,
      columnTotals,
      total: appointmentsGrandTotal,
      cancellationsTotal,
      noShowsTotal,
    },
  };
}

function escapeCsvCell(value: string): string {
  // Previene inyección de fórmulas en hojas de cálculo y escapa comas/comillas.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

/** Etiqueta legible de una supresión, compartida entre pantalla y exportación CSV. */
export function formatSuppressionLabel(
  reason: ReportSuppressionReason,
  minimumGroupSize: number,
): string {
  return reason === "below_threshold"
    ? `Suprimido (< ${minimumGroupSize})`
    : "Suprimido (complementario)";
}

/** Texto accesible de una celda agregada, compartido entre pantalla y exportación CSV. */
export function formatAggregateCountCell(
  cell: AggregateCountCell,
  minimumGroupSize: number,
): string {
  if (!cell.suppressed) {
    return String(cell.count);
  }
  return formatSuppressionLabel(cell.reason, minimumGroupSize);
}

/**
 * Serializa el reporte agregado a CSV coincidente con la pantalla.
 * Incluye periodo, zona horaria, filtros, umbral mínimo y nota de cálculo.
 */
export function serializeAggregateReportCsv(report: AggregateReport): string {
  const { metadata, requests, waitTime, appointments } = report;
  const minSize = metadata.minimumGroupSize;
  const lines: string[] = [];

  const pushRow = (cols: readonly string[]) => {
    lines.push(cols.map(escapeCsvCell).join(","));
  };

  pushRow(["sección", "indicador", "presencial", "en_línea", "total"]);
  pushRow(["metadatos", "periodo_desde", "", "", metadata.periodFrom]);
  pushRow(["metadatos", "periodo_hasta", "", "", metadata.periodTo]);
  pushRow(["metadatos", "zona_horaria", "", "", metadata.timeZone]);
  pushRow(["metadatos", "filtro_modalidad", "", "", metadata.modalityFilter]);
  pushRow(["metadatos", "grupo_mínimo", "", "", String(minSize)]);
  pushRow(["metadatos", "límite_consulta_alcanzado", "", "", metadata.truncated ? "sí" : "no"]);
  pushRow(["metadatos", "cálculo", "", "", metadata.calculationNote]);

  for (const row of requests.rows) {
    pushRow(["solicitudes", row.status, "", "", formatAggregateCountCell(row.cell, minSize)]);
  }
  pushRow(["solicitudes", "total", "", "", formatAggregateCountCell(requests.total, minSize)]);

  if (waitTime.status === "empty") {
    pushRow(["tiempo_espera", "estado", "", "", "Sin datos"]);
  } else if (waitTime.status === "suppressed") {
    pushRow(["tiempo_espera", "estado", "", "", formatSuppressionLabel(waitTime.reason, minSize)]);
  } else {
    pushRow(["tiempo_espera", "muestra", "", "", String(waitTime.sampleCount)]);
    pushRow(["tiempo_espera", "promedio_horas", "", "", String(waitTime.averageHours)]);
    pushRow(["tiempo_espera", "mediana_horas", "", "", String(waitTime.medianHours)]);
  }

  for (const row of appointments.rows) {
    pushRow([
      "atenciones",
      row.status,
      formatAggregateCountCell(row.inPerson, minSize),
      formatAggregateCountCell(row.online, minSize),
      formatAggregateCountCell(row.total, minSize),
    ]);
  }
  pushRow([
    "atenciones",
    "total",
    formatAggregateCountCell(appointments.columnTotals.inPerson, minSize),
    formatAggregateCountCell(appointments.columnTotals.online, minSize),
    formatAggregateCountCell(appointments.total, minSize),
  ]);
  pushRow([
    "resumen_atenciones",
    "cancelaciones_total",
    "",
    "",
    formatAggregateCountCell(appointments.cancellationsTotal, minSize),
  ]);
  pushRow([
    "resumen_atenciones",
    "inasistencias_total",
    "",
    "",
    formatAggregateCountCell(appointments.noShowsTotal, minSize),
  ]);

  return lines.join("\r\n");
}

/** Serializa el reporte agregado a JSON coincidente con la pantalla. */
export function serializeAggregateReportJson(report: AggregateReport): string {
  return JSON.stringify(report, null, 2);
}

/** Nombre de archivo determinista para la exportación, sin datos personales. */
export function buildReportExportFileName(
  filters: AggregateReportFilters,
  format: ReportExportFormat,
): string {
  return `cereti-reporte-agregado-${filters.from}-a-${filters.to}-${filters.modality}.${format}`;
}
