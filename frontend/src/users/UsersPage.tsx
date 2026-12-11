"use client";

import { Plus, Users, Pencil } from "lucide-react";
import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/auth/ProtectedRoute";
import { FeedbackToast } from "@/design/FeedbackToast";
import { LoadingSpinner } from "@/design/LoadingSpinner";
import { roleLabel } from "@/auth/types";
import { requestErrorMessage, requestFieldErrors } from "@/locations/errors";
import { createUser, listUsers, setUserActive, updateUser } from "./api";
import { UserForm } from "./UserForm";
import type { CreateUserInput, ManagedUser, UpdateUserInput } from "./types";
import "@/design/phase-four.css";

export function UsersPage() {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [editing, setEditing] = useState<ManagedUser | null>(null);
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmUser, setConfirmUser] = useState<ManagedUser | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    let cancelled = false;

    void listUsers()
      .then((data) => {
        if (!cancelled) setUsers(data);
      })
      .catch((caught) => {
        if (!cancelled) setError(requestErrorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function replaceUser(updated: ManagedUser) {
    setUsers((current) =>
      current
        .map((user) => (user.id === updated.id ? updated : user))
        .sort((a, b) => a.name.localeCompare(b.name)),
    );
  }

  async function save(input: CreateUserInput | UpdateUserInput) {
    setSaving(true);
    setError("");
    setSuccess("");
    setFieldErrors({});
    try {
      if (editing) {
        replaceUser(await updateUser(editing.id, input as UpdateUserInput));
        setEditing(null);
        setSuccess("User updated.");
      } else {
        const created = await createUser(input as CreateUserInput);
        setUsers((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name)));
        setAdding(false);
        setSuccess("User created.");
      }
    } catch (caught) {
      setError(requestErrorMessage(caught));
      setFieldErrors(requestFieldErrors(caught));
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(user: ManagedUser) {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      replaceUser(await setUserActive(user.id, !user.is_active));
      setConfirmUser(null);
      setSuccess(user.is_active ? "User deactivated." : "User activated.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ProtectedRoute allowedRole="owner_admin">
      <main className="phase-four min-h-screen px-5 py-8 sm:px-8 lg:px-10">
        <div className="mx-auto max-w-[1500px]">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#356B45]">Administration / access</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight">Users</h1>
              <p className="mt-2 text-sm text-[#6B756F]">Manage staff access without deleting historical records.</p>
            </div>
            <button
              type="button"
              onClick={() => { setEditing(null); setAdding(true); setError(""); }}
              className="phase-four-primary"
            >
              <Plus className="size-4" />Add user
            </button>
          </div>

          <FeedbackToast message={error} />
          <FeedbackToast message={success} tone="success" />

          {(adding || editing) && (
            <section className="phase-four-panel mt-6 p-5 sm:p-7">
              <h2 className="mb-5 text-xl font-semibold">{editing ? "Edit user" : "Add user"}</h2>
              <p className="mb-5 text-sm text-[#6B756F]">{editing ? "Update identity, role or password. Leave the password empty to keep it unchanged." : "Create a staff account. The welcome email does not include its password."}</p>
              <UserForm
                key={editing?.id ?? "new"}
                user={editing ?? undefined}
                submitting={saving}
                errors={fieldErrors}
                onInput={() => setFieldErrors({})}
                onSubmit={save}
                onCancel={() => { setAdding(false); setEditing(null); }}
              />
            </section>
          )}

          {!editing && <section className="phase-four-panel mt-6 overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#DDE5DF] px-5 py-4"><div><h2 className="font-semibold">Staff directory</h2><p className="mt-1 text-sm text-[#6B756F]">{loading ? "Loading…" : `${users.length} accounts · ${users.filter((user) => user.is_active).length} active`}</p></div><Users className="size-5 text-[#356B45]" /></div>
            {loading ? (
              <LoadingSpinner label="Loading users" className="p-8" />
            ) : users.length === 0 ? (
              <p className="p-8 text-center text-[#6B756F]">No users found.</p>
            ) : (
              <>
              <div className="grid gap-3 p-4 md:hidden">{users.map((user) => <article key={user.id} className="rounded-xl border border-[#DDE5DF] p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{user.name}</h3><p className="mt-1 break-all text-sm text-[#6B756F]">{user.email}</p></div><UserStatus active={user.is_active} /></div><p className="mt-3 text-sm">{roleLabel[user.role]}</p><div className="mt-4 flex flex-wrap gap-2 border-t border-[#DDE5DF] pt-4"><button type="button" onClick={() => { setAdding(false); setEditing(user); setError(""); }} className="phase-four-secondary"><Pencil className="size-4" />Edit</button><button type="button" disabled={saving} onClick={() => setConfirmUser(user)} className="phase-four-secondary">{user.is_active ? "Deactivate" : "Activate"}</button></div></article>)}</div>
              <div className="hidden overflow-x-auto md:block">
                <table className="phase-four-table min-w-[720px]">
                  <thead>
                    <tr>
                      <th className="px-4 py-3 font-medium">Name</th>
                      <th className="px-4 py-3 font-medium">Email</th>
                      <th className="px-4 py-3 font-medium">Role</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user) => (
                      <tr key={user.id}>
                        <td className="px-4 py-4 font-medium text-white">{user.name}</td>
                        <td className="px-4 py-4 text-slate-300">{user.email}</td>
                        <td className="px-4 py-4 text-slate-300">{roleLabel[user.role]}</td>
                        <td className="px-4 py-4">
                          <UserStatus active={user.is_active} />
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => { setAdding(false); setEditing(user); setError(""); }}
                              className="phase-four-secondary"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => setConfirmUser(user)}
                              className="phase-four-secondary"
                            >
                              {user.is_active ? "Deactivate" : "Activate"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </section>}
        </div>
        {confirmUser && <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#192D25]/55 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmUser(null); }}><div role="alertdialog" aria-modal="true" aria-labelledby="user-status-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"><h2 id="user-status-title" className="text-xl font-semibold">{confirmUser.is_active ? "Deactivate" : "Activate"} {confirmUser.name}?</h2><p className="mt-3 text-sm leading-6 text-[#6B756F]">{confirmUser.is_active ? "This user will lose access. Historical assignments will remain recorded." : "This user will be able to sign in again."}</p><div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setConfirmUser(null)} className="phase-four-secondary">Cancel</button><button type="button" disabled={saving} onClick={() => void toggleStatus(confirmUser)} className="phase-four-primary">{saving ? "Saving…" : "Confirm"}</button></div></div></div>}
      </main>
    </ProtectedRoute>
  );
}

function UserStatus({ active }: { active: boolean }) { return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${active ? "bg-[#E8F0E9] text-[#356B45]" : "bg-[#EEF1EF] text-[#6B756F]"}`}>{active ? "Active" : "Inactive"}</span>; }
