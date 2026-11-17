import { pathsOfProject } from "@/features/projects/presentation/presentation-of-project";

import { namesOfPrototype } from "../domain/names-of-prototype";

const pathsOfPrototype = {
  collection: (idOfProject: string) =>
    `${pathsOfProject.detail(idOfProject)}/prototypes`,
  create: (idOfProject: string) =>
    `${pathsOfPrototype.collection(idOfProject)}/new`,
  detail: (idOfProject: string, idOfPrototype: string) =>
    `${pathsOfPrototype.collection(idOfProject)}/${idOfPrototype}`,
  edit: (idOfProject: string, idOfPrototype: string) =>
    `${pathsOfPrototype.detail(idOfProject, idOfPrototype)}/edit`,
};

const presentationOfPrototype = {
  entity: {
    name: namesOfPrototype,
  },
} as const;

export { pathsOfPrototype, presentationOfPrototype };
