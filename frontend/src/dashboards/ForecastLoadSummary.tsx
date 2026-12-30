import type { TrailerLoad } from "@/trailer-loads/types";
import { OperationalBadge, LoadProgress } from "./LoadProgress";

export function displayLoadUnits(load: TrailerLoad): string | null {
  return load.tracking_mode === "forecast"
    ? load.forecast?.estimated_units ?? null
    : load.operational_units;
}

export function ForecastAwareBadge({ load }: { load: TrailerLoad }) {
  const units = displayLoadUnits(load);
  if (load.tracking_mode === "forecast" && units === null) {
    return <span className="rounded-full bg-[#EEF2EF] px-2.5 py-1 text-xs font-semibold text-[#53635A]">Forecast unavailable</span>;
  }
  return <span className="inline-flex items-center gap-1">{load.tracking_mode === "forecast" && <span className="text-xs font-semibold text-[#356B45]">Forecast ·</span>}<OperationalBadge units={units ?? "0"} /></span>;
}

export function ForecastAwareProgress({ load }: { load: TrailerLoad }) {
  const units = displayLoadUnits(load);
  return units === null ? <span className="text-sm text-[#6B756F]">Insufficient history</span> : <LoadProgress units={units} />;
}

export function ForecastLoadSummary({ load }: { load: TrailerLoad }) {
  if (load.tracking_mode !== "forecast") return null;
  const forecast = load.forecast;
  if (!forecast || forecast.status !== "estimated") {
    return <p className="text-sm text-[#6B756F]">Forecast unavailable: insufficient valid historical intervals. No count has been inferred.</p>;
  }
  const date = forecast.expected_ready_at
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(forecast.expected_ready_at))
    : "Unavailable";
  const hours = forecast.remaining_hours === null ? "Unavailable" : Number(forecast.remaining_hours) <= 0 ? "Threshold may already be reached" : `${forecast.remaining_hours} hours remaining`;
  return <div className="text-xs leading-5 text-[#6B756F]">
    <p>Forecast range: {forecast.lower_units}–{forecast.upper_units} mattresses (historical 20th–80th percentile rates).</p>
    <p>Forecast readiness: {date} · {hours}. Not a confirmed count.</p>
  </div>;
}
