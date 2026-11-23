import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { CreateFormOfProject } from "@features/projects/forms/create-form-of-project";
import { Page } from "@shared/components/layout/page";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

const CreatePageOfProject = () => (
  <Page
    subtitle="Start a new workspace for your game design and development ideas."
    title={`Create ${PROJECT_DEFINITION.names.singular}`}
  >
    <CreateFormOfProject />
  </Page>
);

export { CreatePageOfProject };
