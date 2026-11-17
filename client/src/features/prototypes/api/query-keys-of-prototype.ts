import { presentationOfPrototype } from "../presentation/presentation-of-prototype";

const rootQueryKeysOfPrototype = [
  presentationOfPrototype.entity.name.plural,
] as const;

const queryKeysOfPrototype = {
  all: rootQueryKeysOfPrototype,
  detail: (idOfPrototype: string) =>
    [...rootQueryKeysOfPrototype, "detail", idOfPrototype] as const,
  list: (idOfProject: string) =>
    [...rootQueryKeysOfPrototype, "list", idOfProject] as const,
  lists: () => [...rootQueryKeysOfPrototype, "list"] as const,
};

export { queryKeysOfPrototype };
