import { capitalizeFirst } from "@/lib/capitalize";

import { namesOfProject } from "../domain/names-of-project";

const routeNameOfProject = "projects";

const pathsOfProject = {
  collection: `/${routeNameOfProject}`,
  detail: (id: string) => `/${routeNameOfProject}/${id}`,
  edit: (id: string) => `/${routeNameOfProject}/${id}/edit`,
};

// Backend-owned entity names are combined with frontend-owned copy and routes.
const presentationOfProject = {
  entity: {
    description:
      `${capitalizeFirst(namesOfProject.plural)} keep your game ideas, prototypes, ` +
      "and experiments organized in one place.",
    name: namesOfProject,
  },
  routeName: routeNameOfProject,
} as const;

export { pathsOfProject, presentationOfProject };
