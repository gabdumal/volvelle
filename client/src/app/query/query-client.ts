import { QueryClient } from "@tanstack/react-query";

const QUERY_GC_TIME_IN_MILLISECONDS = 1_800_000;

/** Local Tauri IPC is not gated by the WebView's internet connectivity status. */
const queryClient = new QueryClient({
  defaultOptions: {
    mutations: {
      networkMode: "always",
      retry: false,
    },
    queries: {
      gcTime: QUERY_GC_TIME_IN_MILLISECONDS,
      networkMode: "always",
      refetchOnWindowFocus: false,
      retry: false,
      staleTime: Infinity,
    },
  },
});

export { queryClient };
