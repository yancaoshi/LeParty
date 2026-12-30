import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig({
  base: "./",
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      "@shared": path.resolve(__dirname, "../client-shared"),
      "@screen": path.resolve(__dirname, "../client-screen/src"),
      "@audience": path.resolve(__dirname, "../client-audience/src"),
    },
  },
  server: {
    port: 33332,
    proxy: {
      "/api": "http://localhost:33333",
      "/uploads": "http://localhost:33333",
      "/shared": "http://localhost:33333",
      "/socket.io": {
        target: "http://localhost:33333",
        ws: true,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
  },
});
