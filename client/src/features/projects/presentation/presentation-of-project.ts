import { namesOfProject } from "../domain/names-of-project";

const routeNameOfProject = "projects";

const pathsOfProject = {
  create: `/${routeNameOfProject}/new`,
  detail: (id: string) => `/${routeNameOfProject}/${id}`,
  edit: (id: string) => `/${routeNameOfProject}/${id}/edit`,
  list: `/${routeNameOfProject}`,
};

// Backend-owned entity names are combined with frontend-owned copy and routes.
const presentationOfProject = {
  entity: {
    name: namesOfProject,
  },
  routeName: routeNameOfProject,
} as const;

export { pathsOfProject, presentationOfProject };
