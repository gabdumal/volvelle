/// <reference types="vite/client" />

declare global {
  interface ImportMetaEnv {
    readonly VITE_DEV_INVOKE_ENABLED?: "1" | "0";
    readonly VITE_DEV_INVOKE_URL?: string;
  }
}

export {};
