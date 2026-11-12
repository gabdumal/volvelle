import { capitalizeFirst } from "@/lib/capitalize";

import { domainDefinitionsOfProject } from "./domain-definitions";

const entityDescription = `${capitalizeFirst(domainDefinitionsOfProject.entityNameInPlural)} keep your game ideas, prototypes, and experiments organized in one place.`;

const definitionsOfProject = {
  ...domainDefinitionsOfProject,
  entityDescription,
} as const;

export { definitionsOfProject };
