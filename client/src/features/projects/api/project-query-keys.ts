import { definitionsOfProjectDomain } from "@/features/projects/lib/domain-definitions";

const projectRoot = [definitionsOfProjectDomain.entityNameInPlural] as const;

const projectKeys = {
  all: projectRoot,
  detail: (id: string) => [...projectRoot, "detail", id] as const,
  details: () => [...projectRoot, "detail"] as const,
  list: () => [...projectRoot, "list"] as const,
};

export { projectKeys };
