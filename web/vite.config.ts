import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // The browser talks to one address only, exactly as in production.
    proxy: { "/api": "http://127.0.0.1:3000" },
  },
});
