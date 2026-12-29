"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, MapPin, Plus, X } from "lucide-react";
import { ProtectedRoute } from "@/auth/ProtectedRoute";
import { LoadingSpinner } from "@/design/LoadingSpinner";
import { FeedbackToast } from "@/design/FeedbackToast";
import { createLocation, listDrivers, listLocations, setLocationActive } from "@/locations/api";
import { requestErrorMessage, requestFieldErrors } from "@/locations/errors";
import { LocationForm } from "@/locations/LocationForm";
import type { DriverOption, Location, LocationInput } from "@/locations/types";

function money(value: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value));
}

function Status({ active }: { active: boolean }) {
  return <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${active ? "bg-[#E8F0E9] text-[#356B45]" : "bg-[#EEF1EF] text-[#6B756F]"}`}>{active ? "Active" : "Inactive"}</span>;
}

function driverName(location: Location): string {
  if (location.route_type === "open") return "Open route";
  const driver = location.dedicated_driver;
  return driver ? `${driver.name}${driver.is_active ? "" : " (Inactive)"}` : "Not assigned";
}

export default function LocationsPage() {
  const [locations, setLocations] = useState<Location[]>([]);
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmLocation, setConfirmLocation] = useState<Location | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const load = useCallback(async () => {
    try {
      const [locationData, driverData] = await Promise.all([listLocations(), listDrivers()]);
      setLocations(locationData);
      setDrivers(driverData);
      setError("");
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([listLocations(), listDrivers()])
      .then(([locationData, driverData]) => {
        if (cancelled) return;
        setLocations(locationData);
        setDrivers(driverData);
        setError("");
      })
      .catch((caught) => { if (!cancelled) setError(requestErrorMessage(caught)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  async function addLocation(input: LocationInput) {
    setSaving(true);
    setError("");
    setSuccess("");
    setFieldErrors({});
    try {
      await createLocation(input);
      setShowForm(false);
      await load();
      setSuccess("Location created.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
      setFieldErrors(requestFieldErrors(caught));
    } finally {
      setSaving(false);
    }
  }

  async function confirmStatusChange() {
    if (!confirmLocation) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      await setLocationActive(confirmLocation.id, !confirmLocation.is_active);
      setConfirmLocation(null);
      await load();
      setSuccess(confirmLocation.is_active ? "Location deactivated." : "Location activated.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
      setConfirmLocation(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ProtectedRoute allowedRole="owner_admin">
      <main className="min-h-screen px-5 pb-14 pt-8 sm:px-8 lg:px-10 lg:pt-10">
        <div className="mx-auto max-w-[1500px]">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.17em] text-[#356B45]">Network configuration</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#202923] sm:text-4xl">Locations</h1>
              <p className="mt-3 text-sm text-[#6B756F]">Manage drop-off locations, pricing, routes and terminal mappings.</p>
            </div>
            <button type="button" onClick={() => setShowForm((value) => !value)} aria-expanded={showForm}
              className="inline-flex items-center gap-2 rounded-xl bg-[#356B45] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#285638] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#356B45]">
              {showForm ? <X className="size-4" /> : <Plus className="size-4" />}{showForm ? "Close form" : "Add location"}
            </button>
          </div>

          <FeedbackToast message={error} />
          <FeedbackToast message={success} tone="success" />

          {showForm && (
            <section className="mt-7 rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm sm:p-7">
              <div className="mb-6"><p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#356B45]">New location</p><h2 className="mt-1 text-xl font-semibold">Location configuration</h2></div>
              <LocationForm drivers={drivers} submitLabel="Create location" submitting={saving} errors={fieldErrors} onInput={() => setFieldErrors({})} onSubmit={addLocation} onCancel={() => setShowForm(false)} />
            </section>
          )}

          <section className="mt-8 overflow-hidden rounded-2xl border border-[#DDE5DF] bg-white shadow-[0_4px_20px_rgba(25,45,37,0.035)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DDE5DF] px-5 py-5 sm:px-6">
              <div><h2 className="text-lg font-semibold">Location directory</h2><p className="mt-1 text-sm text-[#6B756F]">{loading ? "Loading locations…" : `${locations.length} location${locations.length === 1 ? "" : "s"} configured`}</p></div>
              <MapPin className="size-5 text-[#356B45]" aria-hidden="true" />
            </div>
            {loading ? (
              <LoadingSpinner label="Loading locations" className="px-6 py-12" />
            ) : locations.length === 0 ? (
              <div className="px-6 py-12 text-center"><p className="font-medium">No locations have been added.</p><p className="mt-1 text-sm text-[#6B756F]">Use Add location to create the first one.</p></div>
            ) : (
              <>
                <div className="grid gap-3 p-4 md:hidden">
                  {locations.map((location) => (
                    <article key={location.id} className="rounded-xl border border-[#DDE5DF] p-4">
                      <div className="flex items-start justify-between gap-3"><Link href={`/admin/locations/${location.id}`} className="font-semibold text-[#202923] hover:text-[#356B45]">{location.name}</Link><Status active={location.is_active} /></div>
                      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                        <div><dt className="text-xs text-[#6B756F]">Mode / price</dt><dd className="mt-1 font-medium">{location.tracking_mode === "forecast" ? "Forecast · N/A" : `Live · ${money(location.unit_price)}`}</dd></div>
                        <div><dt className="text-xs text-[#6B756F]">Haul threshold</dt><dd className="mt-1 font-medium">{location.haul_threshold}</dd></div>
                        <div><dt className="text-xs text-[#6B756F]">Route / driver</dt><dd className="mt-1 font-medium">{location.tracking_mode === "forecast" ? "Historical only" : driverName(location)}</dd></div>
                        <div><dt className="text-xs text-[#6B756F]">Terminal mappings</dt><dd className="mt-1 font-medium">{location.tracking_mode === "forecast" ? "Not applicable" : `${location.terminal_summary.active} / ${location.terminal_summary.total} active`}</dd></div>
                      </dl>
                      <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#DDE5DF] pt-3 text-sm"><Link href={`/admin/locations/${location.id}`} className="inline-flex items-center gap-1 font-semibold text-[#356B45]">View details <ArrowRight className="size-4" /></Link><button type="button" onClick={() => setConfirmLocation(location)} className="font-medium text-[#6B756F] hover:text-[#202923]">{location.is_active ? "Deactivate" : "Activate"}</button></div>
                    </article>
                  ))}
                </div>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[860px] text-left text-sm">
                    <thead className="bg-[#F8FAF8] text-xs uppercase tracking-wide text-[#6B756F]"><tr>{["Location", "Mode / unit price", "Haul threshold", "Route / driver", "Terminals", "Status", ""].map((heading) => <th key={heading} className="px-5 py-3.5 font-semibold">{heading}</th>)}</tr></thead>
                    <tbody className="divide-y divide-[#DDE5DF]">{locations.map((location) => (
                      <tr key={location.id} className="hover:bg-[#FAFCFA]">
                        <td className="px-5 py-4"><Link href={`/admin/locations/${location.id}`} className="font-semibold text-[#202923] hover:text-[#356B45]">{location.name}</Link></td>
                        <td className="px-5 py-4">{location.tracking_mode === "forecast" ? "Forecast · N/A" : `Live · ${money(location.unit_price)}`}</td><td className="px-5 py-4">{location.haul_threshold}</td>
                        <td className="px-5 py-4">{location.tracking_mode === "forecast" ? "Historical only" : <><span className="font-medium capitalize">{location.route_type}</span><span className="mt-0.5 block text-xs text-[#6B756F]">{driverName(location)}</span></>}</td>
                        <td className="px-5 py-4">{location.tracking_mode === "forecast" ? "Not applicable" : `${location.terminal_summary.active} / ${location.terminal_summary.total} active`}</td>
                        <td className="px-5 py-4"><Status active={location.is_active} /></td>
                        <td className="whitespace-nowrap px-5 py-4 text-right"><Link href={`/admin/locations/${location.id}`} className="mr-4 font-semibold text-[#356B45] hover:underline">Details</Link><button type="button" onClick={() => setConfirmLocation(location)} className="font-medium text-[#6B756F] hover:text-[#202923]">{location.is_active ? "Deactivate" : "Activate"}</button></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>

        {confirmLocation && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#192D25]/55 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmLocation(null); }}>
            <div role="alertdialog" aria-modal="true" aria-labelledby="location-status-title" aria-describedby="location-status-description" className="w-full max-w-md rounded-2xl border border-[#DDE5DF] bg-white p-6 shadow-2xl">
              <h2 id="location-status-title" className="text-xl font-semibold">{confirmLocation.is_active ? "Deactivate" : "Activate"} location?</h2>
              <p id="location-status-description" className="mt-3 text-sm leading-6 text-[#6B756F]">{confirmLocation.is_active ? "This location will be marked inactive; its history and terminal mappings remain intact." : "This location will be available for operations again."} <span className="font-semibold text-[#202923]">{confirmLocation.name}</span></p>
              <div className="mt-6 flex flex-wrap justify-end gap-3"><button type="button" onClick={() => setConfirmLocation(null)} className="rounded-xl border border-[#DDE5DF] px-4 py-2.5 text-sm font-semibold">Cancel</button><button type="button" disabled={saving} onClick={() => void confirmStatusChange()} className="rounded-xl bg-[#356B45] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Saving…" : confirmLocation.is_active ? "Deactivate" : "Activate"}</button></div>
            </div>
          </div>
        )}
      </main>
    </ProtectedRoute>
  );
}
