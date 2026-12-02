import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  async redirects() {
    return [
      { source: "/admin/transaction-reports", destination: "/admin/reports?tab=transactions", permanent: false },
      { source: "/admin/transaction-reports/:kind/:id", destination: "/admin/reports?tab=health", permanent: false },
    ];
  },
};

export default nextConfig;
