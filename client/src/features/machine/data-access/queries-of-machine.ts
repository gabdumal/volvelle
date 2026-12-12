import { queryOptions } from "@tanstack/react-query";

import type { DataOfDevelopmentQuery } from "@/shared/development/registry-of-development-queries";

import { apiOfMachine } from "@/features/machine/data-access/api-of-machine";
import { queryFunctionWithDevelopmentState } from "@/shared/query/query-function-with-development-state";

const keysOfMachine = {
  all: ["machine"] as const,
  settings: () => ["machine", "settings"] as const,
};

const queriesOfMachine = {
  settings: () =>
    queryOptions<DataOfDevelopmentQuery<"machine:settings">>({
      queryFn: queryFunctionWithDevelopmentState(
        "machine:settings",
        async () => await apiOfMachine.getSettings(),
      ),
      queryKey: keysOfMachine.settings(),
    }),
};

export { keysOfMachine, queriesOfMachine };
