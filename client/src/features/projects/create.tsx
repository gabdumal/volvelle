import { Page } from "@/components/page/page";
import { CreateProjectForm } from "@/features/projects/components/create-project-form";

import { presentationOfProject } from "./presentation/presentation";

const pageSubtitle =
  "Start a new workspace for your game design and development ideas.";

const CreateProject = () => (
  <Page
    propsOfHeader={{
      propsOfHeadingSection: {
        subtitle: pageSubtitle,
        title: `New ${presentationOfProject.entity.name.singular}`,
      },
    }}
  >
    <CreateProjectForm />
  </Page>
);

export { CreateProject };
