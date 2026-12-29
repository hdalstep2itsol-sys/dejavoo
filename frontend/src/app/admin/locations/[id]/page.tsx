"use client";

import Link from "next/link";
import { ArrowLeft, Pencil } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProtectedRoute } from "@/auth/ProtectedRoute";
import { LoadingSpinner } from "@/design/LoadingSpinner";
import { FeedbackToast } from "@/design/FeedbackToast";
import {
  getLocation,
  listDrivers,
  setLocationActive,
  updateLocation,
} from "@/locations/api";
import { requestErrorMessage, requestFieldErrors } from "@/locations/errors";
import { LocationForm } from "@/locations/LocationForm";
import { TerminalManager } from "@/locations/TerminalManager";
import type { DriverOption, Location, LocationInput } from "@/locations/types";
import { TrailerLoadPanel } from "@/trailer-loads/TrailerLoadPanel";
import { LocationPriceHistoryPanel } from "@/price-history/LocationPriceHistoryPanel";
import "@/locations/phase-two.css";

export default function LocationDetailPage() {
  const params = useParams<{ id: string }>();
  const [location, setLocation] = useState<Location | null>(null);
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const load = useCallback(async () => {
    try {
      const [locationData, driverData] = await Promise.all([
        getLocation(params.id),
        listDrivers(),
      ]);
      setLocation(locationData);
      setDrivers(driverData);
      setError("");
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    let cancelled = false;

    void Promise.all([getLocation(params.id), listDrivers()])
      .then(([locationData, driverData]) => {
        if (!cancelled) {
          setLocation(locationData);
          setDrivers(driverData);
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

    return () => {
      cancelled = true;
    };
  }, [params.id]);

  async function save(input: LocationInput) {
    if (!location) return;

    setSaving(true);
    setError("");
    setSuccess("");
    setFieldErrors({});
    try {
      setLocation(await updateLocation(location.id, input));
      setEditing(false);
      setSuccess("Location updated.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
      setFieldErrors(requestFieldErrors(caught));
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus() {
    if (!location) return;

    setSaving(true);
    setError("");
    setSuccess("");
    try {
      setLocation(await setLocationActive(location.id, !location.is_active));
      setConfirmStatus(false);
      setSuccess(location.is_active ? "Location deactivated." : "Location activated.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  const locationDrivers =
    location?.dedicated_driver &&
    !drivers.some((driver) => driver.id === location.dedicated_driver?.id)
      ? [location.dedicated_driver, ...drivers]
      : drivers;

  return (
    <ProtectedRoute allowedRole="owner_admin">
      <main className="phase-two-location min-h-screen px-5 pb-14 pt-8 sm:px-8 lg:px-10 lg:pt-10">
        <div className="mx-auto min-w-0 max-w-[1500px]">
          <Link href="/admin/locations" className="inline-flex items-center gap-2 text-sm font-semibold text-[#356B45] hover:underline">
            <ArrowLeft className="size-4" /> Back to locations
          </Link>

          <FeedbackToast message={error} />
          <FeedbackToast message={success} tone="success" />

          {loading ? (
            <LoadingSpinner label="Loading location" className="mt-8 rounded-2xl border border-[#DDE5DF] bg-white p-8" />
          ) : !location ? (
            <p className="mt-8 rounded-2xl border border-[#DDE5DF] bg-white p-8 text-sm text-[#6B756F]">Location could not be loaded.</p>
          ) : (
            <div className="mt-6 grid min-w-0 gap-6">
              <section className="rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm sm:p-7">
                <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#356B45]">
                      Location overview
                    </p>
                    <h1 className="mt-2 text-3xl font-semibold tracking-tight">{location.name}</h1>
                    <p className="mt-2 text-sm text-[#6B756F]">{location.tracking_mode === "forecast" ? "Forecast (Historical) · Historical observations are separate from live trailer and payment records." : "Live (Dejavoo) · Route, pricing, thresholds and operational configuration."}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setEditing((value) => !value)} className="inline-flex items-center gap-2 rounded-xl border border-[#DDE5DF] px-4 py-2.5 text-sm font-semibold text-[#356B45] hover:bg-[#F5F7F5]"><Pencil className="size-4" />{editing ? "Close editor" : "Edit location"}</button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirmStatus(true)}
                    className={`rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60 ${
                      location.is_active
                        ? "border border-red-200 text-red-700 hover:bg-red-50"
                        : "bg-[#356B45] text-white hover:bg-[#285638]"
                    }`}
                  >
                    {location.is_active ? "Deactivate location" : "Activate location"}
                  </button>
                  </div>
                </div>

                <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-xl bg-[#F5F7F5] p-4"><dt className="text-xs text-[#6B756F]">Status / route</dt><dd className="mt-1 font-semibold">{location.is_active ? "Active" : "Inactive"} · {location.tracking_mode === "forecast" ? "Historical only" : location.route_type === "open" ? "Open" : "Dedicated"}</dd></div>
                  <div className="rounded-xl bg-[#F5F7F5] p-4"><dt className="text-xs text-[#6B756F]">Assigned driver</dt><dd className="mt-1 font-semibold">{location.tracking_mode === "forecast" ? "Not applicable" : location.dedicated_driver ? `${location.dedicated_driver.name}${location.dedicated_driver.is_active ? "" : " (Inactive)"}` : "Not assigned"}</dd></div>
                  <div className="rounded-xl bg-[#F5F7F5] p-4"><dt className="text-xs text-[#6B756F]">Price / mattress</dt><dd className="mt-1 font-semibold">{location.tracking_mode === "forecast" ? "Not applicable" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(location.unit_price))}</dd></div>
                  <div className="rounded-xl bg-[#F5F7F5] p-4"><dt className="text-xs text-[#6B756F]">{location.tracking_mode === "forecast" ? "Historical target" : "Warning / haul thresholds"}</dt><dd className="mt-1 font-semibold">{location.tracking_mode === "forecast" ? location.haul_threshold : `${location.early_warning_threshold ?? "Disabled"} / ${location.haul_threshold}`}</dd></div>
                </dl>

                {editing && <div className="mt-7 border-t border-[#DDE5DF] pt-6"><h2 className="mb-5 text-lg font-semibold">Edit configuration</h2>
                <LocationForm
                  key={location.updated_at}
                  drivers={locationDrivers}
                  modeLocked
                  initialValue={{
                    name: location.name,
                    tracking_mode: location.tracking_mode,
                    unit_price: location.unit_price,
                    haul_threshold: location.haul_threshold,
                    early_warning_threshold: location.early_warning_threshold,
                    route_type: location.route_type,
                    dedicated_driver_id: location.dedicated_driver?.id ?? null,
                  }}
                  submitLabel="Save location"
                  submitting={saving}
                  errors={fieldErrors}
                  onInput={() => setFieldErrors({})}
                  onSubmit={save}
                  onCancel={() => setEditing(false)}
                />
                </div>}
              </section>

              {location.tracking_mode === "live" && <TrailerLoadPanel location={location} drivers={drivers} />}

              {location.tracking_mode === "live" && <TerminalManager
                locationId={location.id}
                terminals={location.terminals ?? []}
                onChanged={load}
              />}

              {location.tracking_mode === "live" && <LocationPriceHistoryPanel
                key={`${location.id}-${location.unit_price}-${location.updated_at}`}
                locationId={location.id}
              />}
            </div>
          )}
        </div>
        {confirmStatus && location && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#192D25]/55 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmStatus(false); }}>
            <div role="alertdialog" aria-modal="true" aria-labelledby="detail-status-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <h2 id="detail-status-title" className="text-xl font-semibold">{location.is_active ? "Deactivate" : "Activate"} {location.name}?</h2>
              <p className="mt-3 text-sm leading-6 text-[#6B756F]">{location.is_active ? "The location will be inactive, but its load history and terminal mappings will remain intact." : "The location will be available for operations again."}</p>
              <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setConfirmStatus(false)} className="rounded-xl border border-[#DDE5DF] px-4 py-2.5 text-sm font-semibold">Cancel</button><button type="button" disabled={saving} onClick={() => void toggleStatus()} className="rounded-xl bg-[#356B45] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Saving…" : "Confirm"}</button></div>
            </div>
          </div>
        )}
      </main>
    </ProtectedRoute>
  );
}
