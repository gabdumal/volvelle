import type { PropsWithChildren } from "react";

import { queryClient } from "@app/query/query-client";
import { QueryClientProvider } from "@tanstack/react-query";

const QueryProvider = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

export { QueryProvider };
