import { EditFormOfProject } from "@/features/projects/forms/edit-form-of-project";
import { Route as routeOfProject } from "@/routes/projects/$idOfProject/route";

const EditPageOfProject = () => {
  const { project } = routeOfProject.useRouteContext();

  return <EditFormOfProject key={project.id} project={project} />;
};

export { EditPageOfProject };
