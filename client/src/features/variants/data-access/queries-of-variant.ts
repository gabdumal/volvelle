import { queryOptions } from "@tanstack/react-query";

import { apiOfVariant } from "@/features/variants/data-access/api-of-variant";

const keysOfVariant = {
  all: ["variants"] as const,
  creationRequirements: (idOfPrototype: string) =>
    ["variants", "creation-requirements", idOfPrototype] as const,
  detail: (idOfPrototype: string, idOfVariant: string) =>
    ["variants", "detail", idOfPrototype, idOfVariant] as const,
  list: (idOfPrototype: string) => ["variants", "list", idOfPrototype] as const,
  prototypeConfiguration: (idOfPrototype: string) =>
    ["variants", "prototype-configuration", idOfPrototype] as const,
};

const queriesOfVariant = {
  creationRequirements: (idOfPrototype: string) =>
    queryOptions({
      queryFn: async () => await apiOfVariant.getCreationRequirements(idOfPrototype),
      queryKey: keysOfVariant.creationRequirements(idOfPrototype),
    }),
  detail: (idOfPrototype: string, idOfVariant: string) =>
    queryOptions({
      queryFn: async () => await apiOfVariant.get(idOfPrototype, idOfVariant),
      queryKey: keysOfVariant.detail(idOfPrototype, idOfVariant),
    }),
  list: (idOfPrototype: string) =>
    queryOptions({
      queryFn: async () => await apiOfVariant.list(idOfPrototype),
      queryKey: keysOfVariant.list(idOfPrototype),
    }),
  prototypeConfiguration: (idOfPrototype: string) =>
    queryOptions({
      queryFn: async () => await apiOfVariant.getPrototypeConfiguration(idOfPrototype),
      queryKey: keysOfVariant.prototypeConfiguration(idOfPrototype),
    }),
};

export { keysOfVariant, queriesOfVariant };
