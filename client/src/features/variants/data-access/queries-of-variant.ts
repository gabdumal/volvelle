import { queryOptions } from "@tanstack/react-query";

import { apiOfVariant } from "@/features/variants/data-access/api-of-variant";

const keysOfVariant = {
  all: ["variants"] as const,
  catalogue: (idOfPrototype: string) => ["variants", "catalogue", idOfPrototype] as const,
};

const queriesOfVariant = {
  catalogue: (idOfPrototype: string) =>
    queryOptions({
      queryFn: async () => await apiOfVariant.getCatalogue(idOfPrototype),
      queryKey: keysOfVariant.catalogue(idOfPrototype),
    }),
};

export { keysOfVariant, queriesOfVariant };
