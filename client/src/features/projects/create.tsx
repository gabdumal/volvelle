import { Page } from "@/components/page/page";
import { ProjectForm } from "@/features/projects/components/project-form";

import { definitionsOfProject } from "./lib/definitions";

const PAGE_SUBTITLE =
  "Start a new workspace for your game design and development ideas.";

const CreateProject = () => (
  <Page
    propsOfHeader={{
      propsOfHeadingSection: {
        subtitle: PAGE_SUBTITLE,
        title: `New ${definitionsOfProject.entityNameInSingular}`,
      },
    }}
  >
    <ProjectForm />
  </Page>
);

export { CreateProject };
