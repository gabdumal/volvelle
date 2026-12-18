import { queryOptions } from "@tanstack/react-query";

import { apiOfMachine } from "@/features/machine/data-access/api-of-machine";
import { queryFunctionWithAbort } from "@/shared/query/query-function-with-abort";

const keysOfMachine = {
  all: ["machine"] as const,
  settings: () => ["machine", "settings"] as const,
};

const queriesOfMachine = {
  settings: () =>
    queryOptions({
      queryFn: queryFunctionWithAbort(async () => await apiOfMachine.getSettings()),
      queryKey: keysOfMachine.settings(),
    }),
};

export { keysOfMachine, queriesOfMachine };
