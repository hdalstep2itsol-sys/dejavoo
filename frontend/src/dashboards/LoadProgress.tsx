import {
  trailerBadgeColors,
  trailerProgressLabel,
  trailerProgressColors,
  trailerStatusForUnits,
  trailerStatusLabel,
  trailerVisualProgress,
} from "./trailerStatus";

export function OperationalBadge({ units }: { units: string }) {
  const status = trailerStatusForUnits(units);

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${trailerBadgeColors[status]}`}
    >
      {trailerStatusLabel(status)}
    </span>
  );
}

export function LoadProgress({ units }: { units: string }) {
  const visualWidth = trailerVisualProgress(units);
  const status = trailerStatusForUnits(units);

  return (
    <div className="min-w-28">
      <div className="mb-1 text-sm font-medium">{trailerProgressLabel(units)}%</div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full ${trailerProgressColors[status]}`}
          style={{ width: `${visualWidth}%` }}
        />
      </div>
    </div>
  );
}
