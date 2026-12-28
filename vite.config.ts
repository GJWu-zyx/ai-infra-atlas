import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "/ai-infra-atlas/",
  build: {
    target: "es2022",
    sourcemap: false,
  },
});
