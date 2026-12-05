import { queryOptions } from "@tanstack/react-query";

import type { DataOfDevelopmentQuery } from "@/shared/development/registry-of-development-queries";

import { apiOfVariant } from "@/features/variants/data-access/api-of-variant";
import { queryFunctionWithDevelopmentState } from "@/shared/query/development/query-function-with-development-state";

const keysOfVariant = {
  all: ["variants"] as const,
  catalogue: (idOfPrototype: string) => ["variants", "catalogue", idOfPrototype] as const,
};

const queriesOfVariant = {
  catalogue: (idOfPrototype: string) =>
    queryOptions<DataOfDevelopmentQuery<"variants:catalogue">>({
      queryFn: queryFunctionWithDevelopmentState(
        "variants:catalogue",
        async () => await apiOfVariant.getCatalogue(idOfPrototype),
      ),
      queryKey: keysOfVariant.catalogue(idOfPrototype),
    }),
};

export { keysOfVariant, queriesOfVariant };
