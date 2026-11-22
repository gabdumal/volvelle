import { QueryClient } from "@tanstack/react-query";

/**
 * The frontend talks to a local Tauri/SQLite backend, not an internet API.
 * Queries and mutations must therefore remain runnable while the WebView is
 * considered offline by the browser's connectivity APIs.
 *
 * The application writes persisted domain data through its mutation layer.
 * Successful mutations update or invalidate the corresponding cache entries,
 * so query results remain fresh until an explicit invalidation occurs. If a
 * second process starts writing to the same database, use a finite staleTime.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    mutations: {
      networkMode: "always",
      retry: false,
    },
    queries: {
      networkMode: "always",
      refetchOnWindowFocus: false,
      retry: false,
      staleTime: Infinity,
    },
  },
});

export { queryClient };
