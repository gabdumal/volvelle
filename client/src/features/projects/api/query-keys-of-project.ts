import { presentationOfProject } from "../presentation/presentation-of-project";

const rootQueryKeysOfProject = [
  presentationOfProject.entity.name.plural,
] as const;

const queryKeysOfProject = {
  all: rootQueryKeysOfProject,
  detail: (id: string) => [...rootQueryKeysOfProject, "detail", id] as const,
  list: () => [...rootQueryKeysOfProject, "list"] as const,
};

export { queryKeysOfProject };
