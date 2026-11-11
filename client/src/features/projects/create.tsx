import { Page } from "@/components/page/page";
import { ProjectForm } from "@/features/projects/components/project-form";

import { definitionsOfProject } from "./lib/definitions";

const pageSubtitle =
  "Start a new workspace for your game design and development ideas.";

const CreateProject = () => (
  <Page
    propsOfHeader={{
      propsOfHeadingSection: {
        subtitle: pageSubtitle,
        title: `New ${definitionsOfProject.entityNameInSingular}`,
      },
    }}
  >
    <ProjectForm />
  </Page>
);

export { CreateProject };
