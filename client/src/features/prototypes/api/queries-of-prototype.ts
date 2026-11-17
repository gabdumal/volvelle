import { useQuery } from "@tanstack/react-query";

import { emptyText } from "@/lib/definitions";

import { presentationOfPrototype } from "../presentation/presentation-of-prototype";

import { apiOfPrototype } from "./api-of-prototype";
import { queryKeysOfPrototype } from "./query-keys-of-prototype";

const useListQueryOfPrototype = (
  idOfProject: null | string | undefined,
) =>
  useQuery({
    enabled: typeof idOfProject === "string" && idOfProject.length > emptyText,
    queryFn: () => {
      if (typeof idOfProject !== "string" || idOfProject.length === emptyText) {
        throw new Error(
          `A ${presentationOfPrototype.entity.name.singular} parent Project identifier is required.`,
        );
      }

      return apiOfPrototype.list(idOfProject);
    },
    queryKey:
      typeof idOfProject === "string"
        ? queryKeysOfPrototype.list(idOfProject)
        : queryKeysOfPrototype.lists(),
  });

const useGetQueryOfPrototype = (
  idOfPrototype: null | string | undefined,
) =>
  useQuery({
    enabled:
      typeof idOfPrototype === "string" && idOfPrototype.length > emptyText,
    queryFn: () => {
      if (
        typeof idOfPrototype !== "string" ||
        idOfPrototype.length === emptyText
      ) {
        throw new Error(
          `A ${presentationOfPrototype.entity.name.singular} identifier is required.`,
        );
      }

      return apiOfPrototype.get(idOfPrototype);
    },
    queryKey: queryKeysOfPrototype.detail(idOfPrototype ?? ""),
  });

export { useGetQueryOfPrototype, useListQueryOfPrototype };
