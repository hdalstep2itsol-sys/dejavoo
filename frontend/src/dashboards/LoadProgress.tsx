import { displayUnits, titleCase } from "./format";

export function OperationalBadge({ status, units, threshold }: { status: "active" | "ready"; units?: string; threshold?: string }) {
  const count = Number(units);
  const limit = Number(threshold);
  const excess = Number.isFinite(count) && Number.isFinite(limit) ? count - limit : 0;
  const label = status === "ready"
    ? excess > 0 ? `Ready — ${displayUnits(excess)} Over Threshold` : "Ready for Pickup"
    : Number.isFinite(count) && count >= 60 ? "Almost Ready" : "Filling";

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
        status === "ready"
          ? "bg-emerald-950 text-emerald-300"
          : "bg-cyan-950 text-cyan-300"
      }`}
    >
      {units !== undefined && threshold !== undefined ? label : titleCase(status)}
    </span>
  );
}

export function LoadProgress({ percentage }: { percentage: string }) {
  const numeric = Number(percentage);
  const visualWidth = Math.min(Math.max(numeric, 0), 100);

  return (
    <div className="min-w-28">
      <div className="mb-1 text-sm font-medium">{Math.round(visualWidth)}%</div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-cyan-400"
          style={{ width: `${visualWidth}%` }}
        />
      </div>
    </div>
  );
}
