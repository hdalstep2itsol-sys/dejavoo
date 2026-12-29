"use client";

import { FormEvent, useState } from "react";
import type { DriverOption, LocationInput, LocationRouteType, LocationTrackingMode } from "./types";
import { FieldError } from "@/design/FeedbackToast";

const emptyLocation: LocationInput = {
  name: "",
  tracking_mode: "live",
  unit_price: "",
  haul_threshold: "70.00",
  early_warning_threshold: null,
  route_type: "open",
  dedicated_driver_id: null,
};

export function LocationForm({
  drivers,
  initialValue = emptyLocation,
  submitLabel,
  submitting,
  onSubmit,
  onCancel,
  errors = {},
  onInput,
  modeLocked = false,
}: {
  drivers: DriverOption[];
  initialValue?: LocationInput;
  submitLabel: string;
  submitting: boolean;
  onSubmit: (input: LocationInput) => Promise<void>;
  onCancel?: () => void;
  errors?: Record<string, string[]>;
  onInput?: () => void;
  modeLocked?: boolean;
}) {
  const [form, setForm] = useState<LocationInput>(initialValue);

  function setRouteType(routeType: LocationRouteType) {
    setForm((current) => ({
      ...current,
      route_type: routeType,
      dedicated_driver_id:
        routeType === "open" ? null : current.dedicated_driver_id,
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await onSubmit(form);
  }

  return (
    <form className="grid gap-5" onSubmit={handleSubmit}>
      <label className="grid gap-2 text-sm font-semibold text-[#202923]">
        Tracking mode
        <select value={form.tracking_mode} disabled={modeLocked} onChange={(event) => {
          const tracking_mode = event.target.value as LocationTrackingMode;
          setForm({ ...form, tracking_mode, unit_price: tracking_mode === "forecast" ? "0.00" : "", early_warning_threshold: null, route_type: "open", dedicated_driver_id: null });
          onInput?.();
        }} className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-3 font-normal outline-none focus:border-[#356B45]">
          <option value="live">Live (Dejavoo)</option>
          <option value="forecast">Forecast (Historical)</option>
        </select>
        <FieldError message={errors.tracking_mode?.[0]} />
      </label>
      <label className="grid gap-2 text-sm font-semibold text-[#202923]">
        Location name
        <input
          required
          maxLength={255}
          value={form.name}
          onChange={(event) => { setForm({ ...form, name: event.target.value }); onInput?.(); }}
          aria-invalid={Boolean(errors.name?.length)}
          className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-3 font-normal outline-none focus:border-[#356B45] focus:ring-3 focus:ring-[#E8F0E9]"
        />
        <FieldError message={errors.name?.[0]} />
      </label>

      <div className="grid gap-5 sm:grid-cols-2">
        {form.tracking_mode === "live" && <label className="grid gap-2 text-sm font-semibold text-[#202923]">
          Price per unit
          <input
            required
            type="number"
            min="0.01"
            step="0.01"
            value={form.unit_price}
            onChange={(event) => { setForm({ ...form, unit_price: event.target.value }); onInput?.(); }}
            aria-invalid={Boolean(errors.unit_price?.length)}
            className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-3 font-normal outline-none focus:border-[#356B45] focus:ring-3 focus:ring-[#E8F0E9]"
          />
          <FieldError message={errors.unit_price?.[0]} />
        </label>}
        <label className="grid gap-2 text-sm font-semibold text-[#202923]">
          Haul threshold
          <input
            required
            type="number"
            min="0.01"
            step="0.01"
            value={form.haul_threshold}
            onChange={(event) => { setForm({ ...form, haul_threshold: event.target.value }); onInput?.(); }}
            aria-invalid={Boolean(errors.haul_threshold?.length)}
            className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-3 font-normal outline-none focus:border-[#356B45] focus:ring-3 focus:ring-[#E8F0E9]"
          />
          <FieldError message={errors.haul_threshold?.[0]} />
        </label>
      </div>

      {form.tracking_mode === "live" && <label className="grid gap-2 text-sm font-semibold text-[#202923]">
        Early warning units (optional)
        <input
          type="number"
          min="0.01"
          step="0.01"
          value={form.early_warning_threshold ?? ""}
          onChange={(event) => { onInput?.(); setForm({
            ...form,
            early_warning_threshold: event.target.value || null,
          }); }}
          aria-invalid={Boolean(errors.early_warning_threshold?.length)}
          placeholder="Disabled"
          className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-3 font-normal outline-none focus:border-[#356B45] focus:ring-3 focus:ring-[#E8F0E9]"
        />
        <FieldError message={errors.early_warning_threshold?.[0]} />
        <span className="text-xs font-normal text-[#6B756F]">Leave blank until an early warning threshold is approved.</span>
      </label>}

      {form.tracking_mode === "live" && <label className="grid gap-2 text-sm font-semibold text-[#202923]">
        Route type
        <select
          value={form.route_type}
          onChange={(event) => { setRouteType(event.target.value as LocationRouteType); onInput?.(); }}
          aria-invalid={Boolean(errors.route_type?.length)}
          className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-3 font-normal outline-none focus:border-[#356B45] focus:ring-3 focus:ring-[#E8F0E9]"
        >
          <option value="open">Open</option>
          <option value="dedicated">Dedicated</option>
        </select>
        <FieldError message={errors.route_type?.[0]} />
      </label>}

      {form.tracking_mode === "live" && form.route_type === "dedicated" && (
        <label className="grid gap-2 text-sm font-semibold text-[#202923]">
          Dedicated driver
          <select
            required
            value={form.dedicated_driver_id ?? ""}
            onChange={(event) => {
              onInput?.(); setForm({
                ...form,
                dedicated_driver_id: event.target.value ? Number(event.target.value) : null,
              });
            }}
            aria-invalid={Boolean(errors.dedicated_driver_id?.length)}
            className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-3 font-normal outline-none focus:border-[#356B45] focus:ring-3 focus:ring-[#E8F0E9]"
          >
            <option value="">Select a driver</option>
            {drivers.map((driver) => (
              <option key={driver.id} value={driver.id} disabled={!driver.is_active}>
                {driver.name} ({driver.email}){driver.is_active ? "" : " - Inactive"}
              </option>
            ))}
          </select>
          <FieldError message={errors.dedicated_driver_id?.[0]} />
        </label>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-[#356B45] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#285638] disabled:opacity-60"
        >
          {submitting ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-[#DDE5DF] px-5 py-3 text-sm font-semibold text-[#202923] transition hover:bg-[#F5F7F5]"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
