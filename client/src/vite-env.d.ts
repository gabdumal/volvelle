/// <reference types="vite/client" />

declare global {
  interface ImportMetaEnv {
    readonly VITE_VARIANTS_DATA_SOURCE?: "mock" | "tauri";
  }
}

export {};
