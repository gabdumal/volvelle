import { capitalizeFirst } from "@/lib/capitalize";

import { definitionsOfProjectDomain } from "./domain-definitions";

const routeName = definitionsOfProjectDomain.entityNameInPlural;
const { entityNameInSingular } = definitionsOfProjectDomain;
const { entityNameInPlural } = definitionsOfProjectDomain;
const entityDescription = `${capitalizeFirst(entityNameInPlural)} keep your game ideas, prototypes, and experiments organized in one place.`;

const definitionsOfProject = {
  entityDescription,
  entityNameInPlural,
  entityNameInSingular,
  routeName,
} as const;

export { definitionsOfProject };
