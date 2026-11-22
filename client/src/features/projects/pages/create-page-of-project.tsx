import { Page } from "@/components/page/page";

import { CreateFormOfProject } from "../components/create-form-of-project";
import { presentationOfProject } from "../presentation/presentation-of-project";

const pageSubtitle =
  "Start a new workspace for your game design and development ideas.";

const CreatePageOfProject = () => (
  <Page
    propsOfHeader={{
      propsOfHeadingSection: {
        subtitle: pageSubtitle,
        title: `Create ${presentationOfProject.entity.name.singular}`,
      },
    }}
  >
    <CreateFormOfProject />
  </Page>
);

export { CreatePageOfProject };
