/// <reference types="vite/client" />

declare global {
  interface ImportMetaEnv {
    readonly VITE_DEV_INVOKE_ENABLED?: "1" | "0";
    readonly VITE_DEV_INVOKE_URL?: string;
    readonly VITE_VARIANTS_DATA_SOURCE?: "mock" | "tauri";
  }
}

export {};
