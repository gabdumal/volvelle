import { QueryClient } from "@tanstack/react-query";

const TIME_IN_MILLISECONDS_FOR_QUERY_GC = 1_800_000;

/** Local Tauri IPC is not gated by the WebView's internet connectivity status. */
const queryClient = new QueryClient({
  defaultOptions: {
    mutations: {
      networkMode: "always",
      retry: false,
    },
    queries: {
      gcTime: TIME_IN_MILLISECONDS_FOR_QUERY_GC,
      networkMode: "always",
      refetchOnWindowFocus: false,
      retry: false,
      staleTime: Infinity,
    },
  },
});

export { queryClient };
