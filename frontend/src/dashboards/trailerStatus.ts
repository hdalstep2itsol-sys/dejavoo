export type TrailerStatus = "filling" | "almost_ready" | "ready" | "over";

export const TRAILER_READY_UNITS = 70;

export const trailerBadgeColors: Record<TrailerStatus, string> = {
  filling: "bg-slate-800 text-slate-200",
  almost_ready: "bg-amber-950 text-amber-300",
  ready: "bg-emerald-950 text-emerald-300",
  over: "bg-red-950 text-red-300",
};

export const trailerProgressColors: Record<TrailerStatus, string> = {
  filling: "bg-slate-400",
  almost_ready: "bg-amber-400",
  ready: "bg-emerald-400",
  over: "bg-red-400",
};

export function trailerStatusForUnits(units: string | number): TrailerStatus {
  const count = Number(units);
  if (!Number.isFinite(count) || count < 60) return "filling";
  if (count < TRAILER_READY_UNITS) return "almost_ready";
  if (count < 75) return "ready";
  return "over";
}

export function trailerStatusLabel(status: TrailerStatus): string {
  return {
    filling: "Filling",
    almost_ready: "Almost Ready",
    ready: "Ready",
    over: "Over",
  }[status];
}

export function trailerVisualProgress(units: string | number): number {
  const count = Number(units);
  if (!Number.isFinite(count)) return 0;
  return Math.min(Math.max((count / TRAILER_READY_UNITS) * 100, 0), 100);
}

export function trailerProgressLabel(units: string | number): number {
  const progress = Math.round(trailerVisualProgress(units));
  return Number(units) < TRAILER_READY_UNITS ? Math.min(progress, 99) : progress;
}
