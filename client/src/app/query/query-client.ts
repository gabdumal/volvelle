import { QueryClient } from "@tanstack/react-query";

/** Tauri IPC is local application I/O, independent of browser internet connectivity. */
const queryClient = new QueryClient({
  defaultOptions: {
    mutations: { networkMode: "always" },
    queries: { networkMode: "always", retry: false, staleTime: Infinity },
  },
});

export { queryClient };
