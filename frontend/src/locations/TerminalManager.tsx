"use client";

import { FormEvent, useState } from "react";
import {
  createTerminal,
  setTerminalActive,
  updateTerminal,
} from "./api";
import { requestErrorMessage, requestFieldErrors } from "./errors";
import { FeedbackToast, FieldError } from "@/design/FeedbackToast";
import type { TerminalMapping } from "./types";

function optionalIdentifier(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function TerminalEditor({
  locationId,
  terminal,
  onChanged,
}: {
  locationId: number;
  terminal: TerminalMapping;
  onChanged: () => Promise<void>;
}) {
  const [tpn, setTpn] = useState(terminal.tpn ?? "");
  const [termId, setTermId] = useState(terminal.term_id ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    setFieldErrors({});

    try {
      await updateTerminal(locationId, terminal.id, {
        tpn: optionalIdentifier(tpn),
        term_id: optionalIdentifier(termId),
      });
      await onChanged();
      setSuccess("Terminal mapping saved.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
      setFieldErrors(requestFieldErrors(caught));
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus() {
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      await setTerminalActive(locationId, terminal.id, !terminal.is_active);
      await onChanged();
      setSuccess(terminal.is_active ? "Terminal deactivated." : "Terminal activated.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="rounded-xl border border-[#DDE5DF] bg-[#F8FAF8] p-4">
      <div className="grid gap-4 md:grid-cols-2">
        <label className="grid gap-2 text-sm">
          TPN
          <input
            maxLength={64}
            value={tpn}
            onChange={(event) => { setTpn(event.target.value); setFieldErrors({}); }}
            aria-invalid={Boolean(fieldErrors.tpn?.length)}
            placeholder="Not assigned"
            className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-2.5 outline-none focus:border-[#356B45]"
          />
          <FieldError message={fieldErrors.tpn?.[0]} />
        </label>
        <label className="grid gap-2 text-sm">
          Terminal ID
          <input
            maxLength={64}
            value={termId}
            onChange={(event) => { setTermId(event.target.value); setFieldErrors({}); }}
            aria-invalid={Boolean(fieldErrors.term_id?.length)}
            placeholder="Not assigned"
            className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-2.5 outline-none focus:border-[#356B45]"
          />
          <FieldError message={fieldErrors.term_id?.[0]} />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            terminal.is_active
              ? "bg-[#E8F0E9] text-[#356B45]"
              : "bg-[#EEF1EF] text-[#6B756F]"
          }`}
        >
          {terminal.is_active ? "Active" : "Inactive"}
        </span>
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[#356B45] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          Save mapping
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={toggleStatus}
          className="rounded-xl border border-[#DDE5DF] px-4 py-2.5 text-sm font-semibold text-[#356B45] disabled:opacity-60"
        >
          {terminal.is_active ? "Deactivate" : "Activate"}
        </button>
      </div>
      <FeedbackToast message={error} />
      <FeedbackToast message={success} tone="success" />
    </form>
  );
}

export function TerminalManager({
  locationId,
  terminals,
  onChanged,
}: {
  locationId: number;
  terminals: TerminalMapping[];
  onChanged: () => Promise<void>;
}) {
  const [tpn, setTpn] = useState("");
  const [termId, setTermId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function addTerminal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    setFieldErrors({});

    try {
      await createTerminal(locationId, {
        tpn: optionalIdentifier(tpn),
        term_id: optionalIdentifier(termId),
      });
      setTpn("");
      setTermId("");
      await onChanged();
      setSuccess("Terminal mapping added.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
      setFieldErrors(requestFieldErrors(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm sm:p-7">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#356B45]">
          Dejavoo terminals
        </p>
        <h2 className="mt-2 text-2xl font-semibold">Terminal mappings</h2>
        <p className="mt-2 text-sm text-[#6B756F]">
          {terminals.filter((terminal) => terminal.is_active).length} of {terminals.length} mappings active. TPN and Terminal ID are shown as configured; the system does not label physical or Cloud POS type.
        </p>
      </div>

      <form onSubmit={addTerminal} className="mt-6 rounded-xl border border-[#DDE5DF] bg-[#F8FAF8] p-4 sm:p-5">
        <h3 className="font-semibold">Add terminal mapping</h3>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="grid gap-2 text-sm">
            TPN
            <input
              maxLength={64}
              value={tpn}
              onChange={(event) => { setTpn(event.target.value); setFieldErrors({}); }}
              aria-invalid={Boolean(fieldErrors.tpn?.length)}
              placeholder="Enter confirmed TPN"
              className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-2.5 outline-none focus:border-[#356B45]"
            />
            <FieldError message={fieldErrors.tpn?.[0]} />
          </label>
          <label className="grid gap-2 text-sm">
            Terminal ID
            <input
              maxLength={64}
              value={termId}
              onChange={(event) => { setTermId(event.target.value); setFieldErrors({}); }}
              aria-invalid={Boolean(fieldErrors.term_id?.length)}
              placeholder="Enter confirmed Terminal ID"
              className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-2.5 outline-none focus:border-[#356B45]"
            />
            <FieldError message={fieldErrors.term_id?.[0]} />
          </label>
        </div>
        <button
          type="submit"
          disabled={saving || (!tpn.trim() && !termId.trim())}
          className="mt-4 rounded-xl bg-[#356B45] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? "Adding…" : "Add mapping"}
        </button>
        <FeedbackToast message={error} />
        <FeedbackToast message={success} tone="success" />
      </form>

      <div className="mt-6 grid gap-4">
        {terminals.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#DDE5DF] p-6 text-center text-sm text-[#6B756F]">
            No terminal mappings have been added.
          </p>
        ) : (
          terminals.map((terminal) => (
            <TerminalEditor
              key={terminal.id}
              locationId={locationId}
              terminal={terminal}
              onChanged={onChanged}
            />
          ))
        )}
      </div>
    </section>
  );
}
