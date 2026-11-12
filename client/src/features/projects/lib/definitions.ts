import { capitalizeFirst } from "@/lib/capitalize";

import { definitionsOfProjectDomain } from "./definitions-of-domain";

const entityDescription = `${capitalizeFirst(definitionsOfProjectDomain.entity.name.plural)} keep your game ideas, prototypes, and experiments organized in one place.`;

const definitionsOfProject = {
  ...definitionsOfProjectDomain,
  entityDescription,
} as const;

export { definitionsOfProject };
