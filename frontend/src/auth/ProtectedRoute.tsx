"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "./AuthProvider";
import { roleHome, type UserRole } from "./types";
import { LoadingSpinner } from "@/design/LoadingSpinner";

export function ProtectedRoute({
  allowedRole,
  children,
}: {
  allowedRole: UserRole;
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) {
      return;
    }

    if (!user) {
      router.replace("/login");
      return;
    }

    if (user.role !== allowedRole) {
      router.replace(roleHome[user.role]);
    }
  }, [allowedRole, loading, router, user]);

  if (loading || !user || user.role !== allowedRole) {
    return <main className="min-h-screen bg-[#F5F7F5]"><LoadingSpinner label="Checking your session" className="min-h-screen" /></main>;
  }

  return children;
}
