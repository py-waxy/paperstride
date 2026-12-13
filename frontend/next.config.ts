import type { NextConfig } from "next";

const backendOrigin = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

const config: NextConfig = {
  agentRules: false,
  // Docker listens on 0.0.0.0 inside the container. Allow Fast Refresh from the local browser URL.
  allowedDevOrigins: ["127.0.0.1"],
  // Leave room for multipart framing around the API's 10 MiB file limit.
  experimental: { proxyClientMaxBodySize: 10 * 1024 * 1024 + 64 * 1024 },
  async rewrites() {
    return [{ source: "/api/:path*", destination: new URL("/api/:path*", backendOrigin).href }];
  },
};

export default config;
