import { queryOptions } from "@tanstack/react-query";

import type { DataOfDevelopmentQuery } from "@/shared/development/registry-of-development-queries";

import { apiOfVariant } from "@/features/variants/data-access/api-of-variant";
import { queryFunctionWithDevelopmentState } from "@/shared/query/query-function-with-development-state";

const keysOfVariant = {
  all: ["variants"] as const,
  automaticMaterialization: (idOfPrototype: string) =>
    ["variants", "automatic-materialization", idOfPrototype] as const,
  creationRequirements: (idOfPrototype: string) =>
    ["variants", "creation-requirements", idOfPrototype] as const,
  list: (idOfPrototype: string) => ["variants", "list", idOfPrototype] as const,
  prototypeConfiguration: (idOfPrototype: string) =>
    ["variants", "prototype-configuration", idOfPrototype] as const,
};

const queriesOfVariant = {
  automaticMaterialization: (idOfPrototype: string) =>
    queryOptions<DataOfDevelopmentQuery<"variants:automatic-materialization">>({
      queryFn: queryFunctionWithDevelopmentState(
        "variants:automatic-materialization",
        async () => await apiOfVariant.getAutomaticMaterialization(idOfPrototype),
      ),
      queryKey: keysOfVariant.automaticMaterialization(idOfPrototype),
    }),
  creationRequirements: (idOfPrototype: string) =>
    queryOptions<DataOfDevelopmentQuery<"variants:creation-requirements">>({
      queryFn: queryFunctionWithDevelopmentState(
        "variants:creation-requirements",
        async () => await apiOfVariant.getCreationRequirements(idOfPrototype),
      ),
      queryKey: keysOfVariant.creationRequirements(idOfPrototype),
    }),
  list: (idOfPrototype: string) =>
    queryOptions<DataOfDevelopmentQuery<"variants:list">>({
      queryFn: queryFunctionWithDevelopmentState(
        "variants:list",
        async () => await apiOfVariant.list(idOfPrototype),
      ),
      queryKey: keysOfVariant.list(idOfPrototype),
    }),
  prototypeConfiguration: (idOfPrototype: string) =>
    queryOptions<DataOfDevelopmentQuery<"variants:prototype-configuration">>({
      queryFn: queryFunctionWithDevelopmentState(
        "variants:prototype-configuration",
        async () => await apiOfVariant.getPrototypeConfiguration(idOfPrototype),
      ),
      queryKey: keysOfVariant.prototypeConfiguration(idOfPrototype),
    }),
};

export { keysOfVariant, queriesOfVariant };
