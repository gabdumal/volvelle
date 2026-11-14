import { capitalizeFirst } from "@/lib/capitalize";

import { namesOfProject } from "../domain/names";

const presentationOfProject = {
  entity: {
    description: `${capitalizeFirst(namesOfProject.plural)} keep your game ideas, prototypes, and experiments organized in one place.`,
    name: namesOfProject,
  },
  routeName: "projects",
} as const;

export { presentationOfProject };
