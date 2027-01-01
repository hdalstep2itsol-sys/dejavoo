export function formatForecastCount(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Unavailable";
  const count = Number(value);
  return Number.isFinite(count) ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Math.round(count)) : "Unavailable";
}

export function formatForecastPercent(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Unavailable";
  const percent = Number(value);
  return Number.isFinite(percent) ? `${Math.round(percent)}%` : "Unavailable";
}

export function formatForecastRemainingTime(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Unavailable";
  const hours = Number(value);
  if (!Number.isFinite(hours)) return "Unavailable";
  if (hours <= 0) return "0 hours remaining";
  const roundedHours = Math.ceil(hours);
  const days = Math.floor(roundedHours / 24);
  const remainingHours = roundedHours % 24;
  return days ? `${days} ${days === 1 ? "day" : "days"}, ${remainingHours} ${remainingHours === 1 ? "hour" : "hours"} remaining` : `${remainingHours} ${remainingHours === 1 ? "hour" : "hours"} remaining`;
}

export function formatForecastReadyAt(value: string | null | undefined): string {
  if (!value) return "Unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}
