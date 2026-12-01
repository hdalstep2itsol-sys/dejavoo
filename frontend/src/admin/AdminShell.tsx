"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ProtectedRoute } from "@/auth/ProtectedRoute";
import { useAuth } from "@/auth/AuthProvider";
import { requestErrorMessage } from "@/locations/errors";
import { AdminDashboardShell } from "./AdminDashboardShell";

export function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");

  async function handleLogout() {
    setLoggingOut(true);
    setError("");
    try {
      await logout();
      router.replace("/login");
      router.refresh();
    } catch (caught) {
      setError(requestErrorMessage(caught));
      setLoggingOut(false);
    }
  }

  return (
    <ProtectedRoute allowedRole="owner_admin">
      <AdminDashboardShell userName={user?.name ?? "Owner / Admin"} loggingOut={loggingOut} error={error} onLogout={() => void handleLogout()}>
        {children}
      </AdminDashboardShell>
    </ProtectedRoute>
  );
}
