"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Location } from "@/locations/types";
import {
  assignTrailerLoadDriver,
  getCurrentTrailerLoad,
  initializeTrailerLoad,
  listTrailerLoads,
  removeTrailerLoadDriver,
} from "./api";
import type { TrailerLoad, TrailerLoadStatus } from "./types";
import { requestErrorMessage, requestFieldErrors } from "@/locations/errors";
import { LoadingSpinner } from "@/design/LoadingSpinner";
import { FeedbackToast, FieldError } from "@/design/FeedbackToast";
import { LoadTransactions } from "@/transactions/LoadTransactions";
import { ManualAdjustments } from "@/adjustments/ManualAdjustments";
import { trailerStatusForUnits, trailerVisualProgress } from "@/dashboards/trailerStatus";
import { displayLoadUnits, ForecastAwareBadge, ForecastAwareProgress, ForecastLoadSummary } from "@/dashboards/ForecastLoadSummary";
import { formatForecastCount } from "@/dashboards/forecastPresentation";

const statusLabels: Record<TrailerLoadStatus, string> = {
  active: "Active",
  pending_warehouse_count: "Pending warehouse count",
  completed: "Completed",
};

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function userName(user: { name: string; is_active: boolean } | null | undefined, fallback: string): string {
  if (!user) return fallback;

  return `${user.name}${user.is_active ? "" : " (Inactive)"}`;
}

import type { DriverOption } from "@/locations/types";

const commitmentLabels = {
  dedicated: "Dedicated",
  open_claim: "Open claim",
};

function displayUnits(value: string): string {
  return value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value;
}

export function TrailerLoadPanel({
  location,
  drivers,
}: {
  location: Location;
  drivers: DriverOption[];
}) {
  const [currentLoad, setCurrentLoad] = useState<TrailerLoad | null>(null);
  const [history, setHistory] = useState<TrailerLoad[]>([]);
  const [startedAt, setStartedAt] = useState("");
  const [selectedDriverId, setSelectedDriverId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [transactionLoadId, setTransactionLoadId] = useState<number | null>(null);
  const [alertLoadId, setAlertLoadId] = useState<number | null>(null);
  const selectedAlertLoad = history.find((loadCycle) => loadCycle.id === alertLoadId);
  const currentUnits = currentLoad ? displayLoadUnits(currentLoad) : null;
  const readiness = currentUnits === null ? null : trailerStatusForUnits(currentUnits);
  const readinessStyle = readiness ? {
    filling: { badge: "bg-[#EEF2EF] text-[#53635A]", bar: "bg-[#82958A]" },
    almost_ready: { badge: "bg-[#FFF4DC] text-[#9A5D09]", bar: "bg-[#D97706]" },
    ready: { badge: "bg-[#E8F0E9] text-[#356B45]", bar: "bg-[#356B45]" },
    over: { badge: "bg-[#FDEAEA] text-[#A63F3F]", bar: "bg-[#B94949]" },
  }[readiness] : null;

  const load = useCallback(async () => {
    try {
      const [current, loads] = await Promise.all([
        getCurrentTrailerLoad(location.id),
        listTrailerLoads(location.id),
      ]);
      setCurrentLoad(current);
      setHistory(loads);
      setSelectedDriverId(current?.committed_driver?.id.toString() ?? "");
      setError("");
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, [location.id]);

  useEffect(() => {
    let cancelled = false;

    void Promise.all([
      getCurrentTrailerLoad(location.id),
      listTrailerLoads(location.id),
    ])
      .then(([current, loads]) => {
        if (!cancelled) {
          setCurrentLoad(current);
          setHistory(loads);
          setSelectedDriverId(current?.committed_driver?.id.toString() ?? "");
          setError("");
        }
      })
      .catch((caught) => {
        if (!cancelled) {
          setError(requestErrorMessage(caught));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void getCurrentTrailerLoad(location.id)
        .then((current) => { if (!cancelled) setCurrentLoad(current); })
        .catch((caught) => { if (!cancelled) setError(requestErrorMessage(caught)); });
    }, 60_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [location.id]);

  async function initialize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    setFieldErrors({});

    try {
      await initializeTrailerLoad(location.id, new Date(startedAt).toISOString());
      setStartedAt("");
      await load();
      setSuccess("Active trailer initialized.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
      setFieldErrors(requestFieldErrors(caught));
    } finally {
      setSaving(false);
    }
  }

  async function assignDriver(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!currentLoad || !selectedDriverId) {
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");
    setFieldErrors({});

    try {
      const updated = await assignTrailerLoadDriver(
        location.id,
        currentLoad.id,
        Number(selectedDriverId),
      );
      setCurrentLoad(updated);
      setSelectedDriverId(updated.committed_driver?.id.toString() ?? "");
      setSuccess("Driver commitment saved.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
      setFieldErrors(requestFieldErrors(caught));
    } finally {
      setSaving(false);
    }
  }

  async function removeDriver() {
    if (!currentLoad) {
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const updated = await removeTrailerLoadDriver(location.id, currentLoad.id);
      setCurrentLoad(updated);
      setSelectedDriverId("");
      setSuccess("Driver commitment removed.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="min-w-0 rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm sm:p-7">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#356B45]">
        Active trailer
      </p>

      {loading ? (
        <LoadingSpinner label="Loading load cycles" className="mt-4" />
      ) : currentLoad ? (
        <div>
          <div className="mt-5 rounded-2xl border border-[#DDE5DF] bg-[#F8FAF8] p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm text-[#6B756F]">{location.tracking_mode === "forecast" ? "Forecast estimate" : "Actual operational count"} · Load #{currentLoad.id}</p><p className="mt-2 text-4xl font-semibold tracking-tight text-[#202923]">{currentUnits === null ? "Unavailable" : location.tracking_mode === "forecast" ? formatForecastCount(currentUnits) : displayUnits(currentUnits)} <span className="text-base font-medium text-[#6B756F]">mattresses</span></p></div><ForecastAwareBadge load={currentLoad} /></div>
            <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-[#E8F0E9]"><div className={`h-full rounded-full ${readinessStyle?.bar}`} style={{ width: `${currentUnits === null ? 0 : trailerVisualProgress(currentUnits)}%` }} /></div>
            <div className="mt-3"><ForecastLoadSummary load={currentLoad} /></div>
            <div className="mt-2 flex justify-between text-xs text-[#6B756F]"><span>Started {formatDateTime(currentLoad.started_at)}</span><span>70 ready · {displayUnits(location.haul_threshold)} configured haul threshold</span></div>
          </div>
        <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <LoadDetail label="Status" value={statusLabels[currentLoad.status]} />
          <LoadDetail label="Started" value={formatDateTime(currentLoad.started_at)} />
          <LoadDetail label="Location" value={location.name} />
          {location.tracking_mode === "live" && <LoadDetail label="Calculated units" value={displayUnits(currentLoad.calculated_units)} />}
          {location.tracking_mode === "live" && <LoadDetail
            label="Manual adjustments"
            value={displayUnits(currentLoad.manual_adjustment_units)}
          />}
          <LoadDetail label={location.tracking_mode === "forecast" ? "Forecast units" : "Operational units"} value={currentUnits === null ? "Insufficient history" : location.tracking_mode === "forecast" ? formatForecastCount(currentUnits) : displayUnits(currentUnits)} />
          <LoadDetail label="Threshold" value={location.haul_threshold} />
          <div>
            <dt className="text-sm text-slate-400">Readiness</dt>
            <dd className="mt-1 flex flex-wrap items-center gap-3">
              <ForecastAwareBadge load={currentLoad} />
              <ForecastAwareProgress load={currentLoad} />
            </dd>
          </div>
          <LoadDetail
            label="Warehouse actual count"
            value={currentLoad.warehouse_actual_count?.toString() ?? "Not available"}
          />
          <LoadDetail label="Route type" value={location.route_type === "open" ? "Open" : "Dedicated"} />
          <LoadDetail
            label="Dedicated driver"
            value={userName(location.dedicated_driver, "Not applicable")}
          />
          <LoadDetail
            label="Committed driver"
            value={userName(currentLoad.committed_driver, "Not committed")}
          />
          <LoadDetail
            label="Commitment source"
            value={
              currentLoad.commitment_source
                ? commitmentLabels[currentLoad.commitment_source]
                : "Not committed"
            }
          />
          <LoadDetail
            label="Committed at"
            value={
              currentLoad.committed_at
                ? formatDateTime(currentLoad.committed_at)
                : "Not committed"
            }
          />
        </dl>
        </div>
      ) : (
        <div className="mt-5">
          <p className="rounded-xl border border-dashed border-[#DDE5DF] bg-[#F8FAF8] p-4 text-[#6B756F]">
            No active trailer/load has been initialized.
          </p>

          <form onSubmit={initialize} className="mt-5 max-w-md rounded-xl border border-[#DDE5DF] bg-[#F8FAF8] p-5">
            <h2 className="font-semibold">Initialize Active Trailer</h2>
            <p className="mt-1 text-sm text-slate-400">
              Enter the actual trailer start or reset date and time.
            </p>
            <label className="mt-4 grid gap-2 text-sm font-medium">
              Trailer start/reset date and time
              <input
                required
                type="datetime-local"
                value={startedAt}
                onChange={(event) => { setStartedAt(event.target.value); setFieldErrors({}); }}
                aria-invalid={Boolean(fieldErrors.started_at?.length)}
                className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-3 outline-none focus:border-[#356B45]"
              />
              <FieldError message={fieldErrors.started_at?.[0]} />
            </label>
            <button
              type="submit"
              disabled={saving || !startedAt}
              className="mt-4 min-h-11 rounded-xl bg-[#356B45] px-4 py-2.5 font-semibold text-white disabled:opacity-60"
            >
              {saving ? "Initializing..." : "Initialize active trailer"}
            </button>
          </form>
        </div>
      )}

      {!loading && currentLoad && <LoadAlertHistory load={currentLoad} location={location} />}

      {!loading && currentLoad && (
        <form
          onSubmit={assignDriver}
          className="mt-6 max-w-xl rounded-xl border border-[#DDE5DF] bg-[#F8FAF8] p-5"
        >
          <h2 className="font-semibold">Driver commitment</h2>
          <p className="mt-1 text-sm text-slate-400">
            Assign, change, or remove the driver committed to this active load.
          </p>
          <label className="mt-4 grid gap-2 text-sm font-medium">
            Committed driver
            <select
              required
              value={selectedDriverId}
              onChange={(event) => { setSelectedDriverId(event.target.value); setFieldErrors({}); }}
              aria-invalid={Boolean(fieldErrors.driver_id?.length)}
              className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-3 outline-none focus:border-[#356B45]"
            >
              <option value="">Select a driver</option>
              {drivers.map((driver) => (
                <option key={driver.id} value={driver.id}>
                  {driver.name} ({driver.email})
                </option>
              ))}
            </select>
            <FieldError message={fieldErrors.driver_id?.[0]} />
          </label>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={saving || !selectedDriverId}
              className="min-h-11 rounded-xl bg-[#356B45] px-4 py-2.5 font-semibold text-white disabled:opacity-60"
            >
              {saving ? "Saving..." : "Assign / change driver"}
            </button>
            {currentLoad.committed_driver && (
              <button
                type="button"
                disabled={saving}
                onClick={removeDriver}
                className="min-h-11 rounded-xl border border-red-200 px-4 py-2.5 font-semibold text-red-700 disabled:opacity-60"
              >
                Remove commitment
              </button>
            )}
          </div>
        </form>
      )}

      {!loading && currentLoad && location.tracking_mode === "live" && (
        <div className="mt-5 flex flex-wrap gap-3">
          <a href="#manual-adjustments" className="rounded-xl bg-[#356B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#285638]">Add adjustment</a>
          <button type="button" onClick={() => setTransactionLoadId(currentLoad.id)} className="rounded-xl border border-[#DDE5DF] px-4 py-2.5 text-sm font-semibold text-[#356B45] hover:bg-[#F5F7F5]">View current load activity</button>
        </div>
      )}

      <FeedbackToast message={error} />
      <FeedbackToast message={success} tone="success" />

      {!loading && currentLoad && location.tracking_mode === "live" && (
        <div id="manual-adjustments" className="scroll-mt-24">
          <ManualAdjustments key={`current-adjustments-${currentLoad.id}`} locationId={location.id} loadId={currentLoad.id} onChanged={load} />
        </div>
      )}

      <div className="mt-8 min-w-0 border-t border-[#DDE5DF] pt-6">
        <h2 className="text-xl font-semibold">Load History</h2>
        {loading ? null : history.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">No load cycles have been recorded.</p>
        ) : (
          <div className="mt-4 max-w-full overflow-x-auto rounded-xl border border-[#DDE5DF]" role="region" aria-label="Location load history" tabIndex={0}>
            <table className="w-full min-w-[1180px] text-left text-sm">
              <thead className="text-slate-400">
                <tr>
                  <th className="border-b border-slate-800 px-3 py-2 font-medium">Status</th>
                  <th className="border-b border-slate-800 px-3 py-2 font-medium">Started</th>
                  <th className="border-b border-slate-800 px-3 py-2 font-medium">Calculated units</th>
                  <th className="border-b border-slate-800 px-3 py-2 font-medium">Manual adjustments</th>
                  <th className="border-b border-slate-800 px-3 py-2 font-medium">Operational units</th>
                  <th className="border-b border-slate-800 px-3 py-2 font-medium">Swapped</th>
                  <th className="border-b border-slate-800 px-3 py-2 font-medium">Swapped by</th>
                  <th className="border-b border-slate-800 px-3 py-2 font-medium">Actual count</th>
                  <th className="border-b border-slate-800 px-3 py-2 font-medium">Confirmed</th>
                  <th className="border-b border-slate-800 px-3 py-2 font-medium">Confirmed by</th>
                  <th className="border-b border-slate-800 px-3 py-2 font-medium">Notes</th>
                  <th className="border-b border-slate-800 px-3 py-2 font-medium">Activity</th>
                  <th className="border-b border-slate-800 px-3 py-2 font-medium">Alerts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {history.map((loadCycle) => (
                  <tr key={loadCycle.id}>
                    <td className="px-3 py-3">{statusLabels[loadCycle.status]}</td>
                    <td className="px-3 py-3">{formatDateTime(loadCycle.started_at)}</td>
                    <td className="px-3 py-3">{location.tracking_mode === "forecast" ? "Not applicable" : displayUnits(loadCycle.calculated_units)}</td>
                    <td className="px-3 py-3">{location.tracking_mode === "forecast" ? "Not applicable" : displayUnits(loadCycle.manual_adjustment_units)}</td>
                    <td className="px-3 py-3">{location.tracking_mode === "forecast" ? loadCycle.forecast?.estimated_units ? `Forecast ${formatForecastCount(loadCycle.forecast.estimated_units)}` : "Forecast unavailable" : displayUnits(loadCycle.operational_units)}</td>
                    <td className="px-3 py-3">
                      {loadCycle.swapped_at ? formatDateTime(loadCycle.swapped_at) : "Not available"}
                    </td>
                    <td className="px-3 py-3">{userName(loadCycle.swapped_by, "Not available")}</td>
                    <td className="px-3 py-3">
                      {loadCycle.warehouse_actual_count ?? "Not available"}
                    </td>
                    <td className="px-3 py-3">
                      {loadCycle.warehouse_confirmed_at
                        ? formatDateTime(loadCycle.warehouse_confirmed_at)
                        : "Not available"}
                    </td>
                    <td className="px-3 py-3">
                      {userName(loadCycle.warehouse_confirmed_by, "Not available")}
                    </td>
                    <td className="max-w-xs whitespace-normal px-3 py-3">
                      {loadCycle.warehouse_notes ?? "Not available"}
                    </td>
                    <td className="px-3 py-3">
                      {location.tracking_mode === "live" ? <button
                        type="button"
                        onClick={() => setTransactionLoadId(loadCycle.id)}
                        className="font-semibold text-cyan-300"
                      >
                        View
                      </button> : "Not applicable"}
                    </td>
                    <td className="px-3 py-3">
                      <button type="button" onClick={() => setAlertLoadId(loadCycle.id)} className="font-semibold text-cyan-300">
                        View alerts
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {selectedAlertLoad && <LoadAlertHistory load={selectedAlertLoad} location={location} />}
      </div>

      {transactionLoadId !== null && (
        <LoadTransactions
          key={transactionLoadId}
          locationId={location.id}
          loadId={transactionLoadId}
          onClose={() => setTransactionLoadId(null)}
        />
      )}
      {transactionLoadId !== null && transactionLoadId !== currentLoad?.id && (
        <ManualAdjustments
          key={`adjustments-${transactionLoadId}`}
          locationId={location.id}
          loadId={transactionLoadId}
          onChanged={load}
        />
      )}
    </section>
  );
}

function LoadAlertHistory({ load, location }: { load: TrailerLoad; location: Location }) {
  return (
    <div className="mt-6 rounded-xl border border-[#DDE5DF] bg-[#F8FAF8] p-4 sm:p-5">
      <h2 className="font-semibold">{location.tracking_mode === "forecast" ? "Forecast email alerts" : "Driver email alerts"} · Load #{load.id}</h2>
      <p className="mt-1 text-sm text-[#6B756F]">{location.tracking_mode === "forecast" ? "Estimated thresholds, not confirmed counts." : "Actual unit thresholds."} Warning: {location.early_warning_threshold ?? (Number(location.haul_threshold) > 60 ? "60" : "disabled")} mattresses · Ready: {location.haul_threshold} mattresses. Delivery details appear when triggered.</p>
      {(load.milestone_notifications?.length ?? 0) === 0 ? (
        <p className="mt-3 text-sm text-[#6B756F]">No milestone alerts have been triggered for this load.</p>
      ) : (
        <ul className="mt-3 space-y-2 text-sm">
          {load.milestone_notifications?.map((alert) => (
            <li key={alert.id} className="flex flex-wrap justify-between gap-2 rounded-xl border border-[#DDE5DF] bg-white p-3">
              <span>{alert.milestone.startsWith("forecast_") ? "Forecast " : ""}{alert.milestone.endsWith("early_warning") ? `${displayUnits(alert.milestone_threshold)}-unit warning` : "Ready for pickup"} · {alert.recipient ? `${alert.recipient.name} (${alert.recipient.email})` : "No eligible driver — Admin review needed"}</span>
              <span className={alert.status === "failed" ? "font-semibold text-[#A63F3F]" : alert.status === "pending" ? "font-semibold text-[#9A5D09]" : "font-semibold text-[#356B45]"}>
                {alert.status === "sent" ? `Sent ${alert.sent_at ? formatDateTime(alert.sent_at) : "time unavailable"}` : alert.status === "failed" ? "Failed delivery" : "Pending delivery"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LoadDetail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="mt-1 font-medium text-slate-100">{value}</dd>
    </div>
  );
}
