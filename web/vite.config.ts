import path from "node:path";
import react from "@vitejs/plugin-react";
import { loadEnv, type UserConfig } from "vite";
import { defineConfig } from "vitest/config";

function hasBrandfetchClientId(mode: string): boolean {
  return Boolean(
    loadEnv(mode, import.meta.dirname, "VITE_").VITE_BRANDFETCH_CLIENT_ID,
  );
}

/**
 * Dev server options that serve the API on the app's own address, when API_PROXY_TARGET is set.
 *
 * For the branch preview workflow, which exposes only the dev server, behind a password gate,
 * through a Cloudflare quick tunnel: proxying the API lets the browser reach both through that one address.
 */
function apiProxyServer(isDevServer: boolean): UserConfig["server"] {
  const target = process.env.API_PROXY_TARGET;
  if (!target) return {};
  if (!isDevServer) {
    throw new Error("API_PROXY_TARGET is only for the dev server");
  }
  const forward = { target, headers: { host: "localhost" } };
  return {
    allowedHosts: [".trycloudflare.com"],
    hmr: { clientPort: 443 },
    proxy: { "/v1": forward, "/_allauth": forward },
  };
}

// https://vite.dev/config/
export default defineConfig(({ command, mode, isPreview }) => {
  if (command === "build" && !hasBrandfetchClientId(mode)) {
    throw new Error("VITE_BRANDFETCH_CLIENT_ID must be set to build");
  }

  return {
    plugins: [react()],
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "./src"),
      },
    },
    server: {
      port: 3000,
      ...apiProxyServer(command === "serve" && !isPreview),
    },
    test: {
      alias: {
        "@tests": path.resolve(import.meta.dirname, "./tests"),
      },
      environment: "jsdom",
      setupFiles: ["./tests/setup.ts"],
      mockReset: true,
      unstubEnvs: true,
      unstubGlobals: true,
      testTimeout: 15_000,
      env: {
        VITE_API_URL: "http://api.test",
        TZ: "UTC",
      },
    },
  };
});
