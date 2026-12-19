import { queryOptions } from "@tanstack/react-query";

import { apiOfMachine } from "@/features/machine/data-access/api-of-machine";

const keysOfMachine = {
  all: ["machine"] as const,
  settings: () => ["machine", "settings"] as const,
};

const queriesOfMachine = {
  settings: () =>
    queryOptions({
      queryFn: async () => await apiOfMachine.getSettings(),
      queryKey: keysOfMachine.settings(),
    }),
};

export { keysOfMachine, queriesOfMachine };
