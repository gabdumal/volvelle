import { pathsOfProject } from "@/features/projects/presentation/presentation-of-project";

import { namesOfPrototype } from "../domain/names-of-prototype";

const pathsOfPrototype = {
  create: (idOfProject: string) => `${pathsOfPrototype.list(idOfProject)}/new`,
  detail: (idOfProject: string, idOfPrototype: string) =>
    `${pathsOfPrototype.list(idOfProject)}/${idOfPrototype}`,
  edit: (idOfProject: string, idOfPrototype: string) =>
    `${pathsOfPrototype.detail(idOfProject, idOfPrototype)}/edit`,
  list: (idOfProject: string) =>
    `${pathsOfProject.detail(idOfProject)}/prototypes`,
};

const presentationOfPrototype = {
  entity: {
    name: namesOfPrototype,
  },
} as const;

export { pathsOfPrototype, presentationOfPrototype };
