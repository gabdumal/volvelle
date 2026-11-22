import { Page } from "@/components/page/page";

import { EditFormOfProject } from "../components/edit-form-of-project";
import { useRouteContextOfProject } from "../components/route-boundary-of-project";
import { presentationOfProject } from "../presentation/presentation-of-project";

const EditPageOfProject = () => {
  const project = useRouteContextOfProject();

  return (
    <Page
      propsOfHeader={{
        propsOfHeadingSection: {
          subtitle: `Update this ${presentationOfProject.entity.name.singular}'s name and description.`,
          title: `Edit ${presentationOfProject.entity.name.singular}`,
        },
      }}
    >
      <EditFormOfProject key={project.id} project={project} />
    </Page>
  );
};

export { EditPageOfProject };
