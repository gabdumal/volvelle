import { presentationOfProject } from "@/features/projects/presentation/presentation";

const projectRoot = [presentationOfProject.entity.name.plural] as const;

const projectKeys = {
  all: projectRoot,
  detail: (id: string) => [...projectRoot, "detail", id] as const,
  details: () => [...projectRoot, "detail"] as const,
  list: () => [...projectRoot, "list"] as const,
};

export { projectKeys };
