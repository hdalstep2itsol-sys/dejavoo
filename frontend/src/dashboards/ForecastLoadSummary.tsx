import type { TrailerLoad } from "@/trailer-loads/types";
import { OperationalBadge, LoadProgress } from "./LoadProgress";
import { formatForecastCount, formatForecastPercent, formatForecastReadyAt, formatForecastRemainingTime } from "./forecastPresentation";
import { trailerProgressColors, trailerStatusForUnits } from "./trailerStatus";

export function displayLoadUnits(load: TrailerLoad): string | null {
  return load.tracking_mode === "forecast"
    ? load.forecast?.estimated_units ?? null
    : load.operational_units;
}

export function ForecastAwareBadge({ load }: { load: TrailerLoad }) {
  const units = displayLoadUnits(load);
  if (load.tracking_mode !== "forecast") return <OperationalBadge units={units ?? "0"} />;
  return <span className="inline-flex flex-wrap items-center gap-1.5">
    <span className="rounded-full bg-[#E8F0E9] px-2.5 py-1 text-xs font-semibold text-[#356B45]">Forecast</span>
    {units === null ? <span className="rounded-full bg-[#EEF2EF] px-2.5 py-1 text-xs font-semibold text-[#53635A]">Readiness unavailable</span> : <OperationalBadge units={units} />}
  </span>;
}

export function ForecastAwareProgress({ load }: { load: TrailerLoad }) {
  const units = displayLoadUnits(load);
  if (units === null) return <span className="text-sm text-[#6B756F]">Insufficient history</span>;
  if (load.tracking_mode !== "forecast") return <LoadProgress units={units} />;
  const fill = Number(load.forecast?.fill_percentage);
  const width = Number.isFinite(fill) ? Math.min(100, Math.max(0, fill)) : 0;
  return <div className="min-w-28">
    <div className="mb-1 text-sm font-medium">Estimated fill {formatForecastPercent(load.forecast?.fill_percentage)}</div>
    <div className="h-2 overflow-hidden rounded-full bg-[#E8F0E9]"><div className={`h-full ${trailerProgressColors[trailerStatusForUnits(units)]}`} style={{ width: `${width}%` }} /></div>
  </div>;
}

export function ForecastLoadSummary({ load }: { load: TrailerLoad }) {
  if (load.tracking_mode !== "forecast") return null;
  const forecast = load.forecast;
  if (!forecast || forecast.status !== "estimated") {
    return <div className="text-sm text-[#6B756F]"><p>Forecast unavailable: not enough confirmed history to estimate a count.</p><p className="mt-2">Estimates are based on historical collection trends and updated using confirmed warehouse counts.</p></div>;
  }
  const range = forecast.lower_units === null || forecast.upper_units === null
    ? "Unavailable"
    : `${formatForecastCount(forecast.lower_units)}–${formatForecastCount(forecast.upper_units)} mattresses`;
  return <div className="text-xs leading-5 text-[#6B756F]">
    <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
      <p>Estimated count: <span className="font-semibold text-[#202923]">{formatForecastCount(forecast.estimated_units)} mattresses</span></p>
      <p>Estimated fill: <span className="font-semibold text-[#202923]">{formatForecastPercent(forecast.fill_percentage)}</span></p>
      <p>Expected readiness: <span className="font-semibold text-[#202923]">{formatForecastReadyAt(forecast.expected_ready_at)}</span></p>
      <p>Remaining time: <span className="font-semibold text-[#202923]">{formatForecastRemainingTime(forecast.remaining_hours)}</span></p>
      <p className="sm:col-span-2">Estimated range: <span className="font-semibold text-[#202923]">{range}</span></p>
    </div>
    <p className="mt-2">Estimates are based on historical collection trends and updated using confirmed warehouse counts. Not a confirmed count.</p>
  </div>;
}
