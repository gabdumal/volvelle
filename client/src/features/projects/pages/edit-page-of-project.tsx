import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { EditFormOfProject } from "@features/projects/forms/edit-form-of-project";
import { Route as routeOfProject } from "@routes/projects/$idOfProject/route";
import { Page } from "@shared/components/layout/page";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

const EditPageOfProject = () => {
  const { project } = routeOfProject.useRouteContext();
  return (
    <Page
      subtitle={`Update this ${PROJECT_DEFINITION.names.singular}'s name and description.`}
      title={`Edit ${PROJECT_DEFINITION.names.singular}`}
    >
      <EditFormOfProject key={project.id} project={project} />
    </Page>
  );
};

export { EditPageOfProject };
