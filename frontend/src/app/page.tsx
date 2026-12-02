"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/auth/AuthProvider";
import { roleHome } from "@/auth/types";
import { LoadingSpinner } from "@/design/LoadingSpinner";

export default function Home() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) {
      return;
    }

    router.replace(user ? roleHome[user.role] : "/login");
  }, [loading, router, user]);

  return (
    <main className="min-h-screen bg-[#F5F7F5]"><LoadingSpinner label="Checking your session" className="min-h-screen" /></main>
  );
}
