import { useParams } from "react-router";

import { EntityQueryBoundary } from "@/components/entity/entity-query-boundary";
import { Page } from "@/components/page/page";
import { NotFoundPage } from "@/features/not-found";
import { capitalizeFirst } from "@/lib/capitalize";

import { isNotFoundErrorOfProject } from "./api/api-of-project";
import { useGetQueryOfProject } from "./api/queries-of-project";
import { EditFormOfProject } from "./components/edit-form-of-project";
import { presentationOfProject } from "./presentation/presentation-of-project";

const EditPageOfProject = () => {
  const { idOfProject } = useParams<{ idOfProject: string }>();
  const projectQuery = useGetQueryOfProject(idOfProject);

  const defaultPageHeader = {
    pageTitle: `Edit ${capitalizeFirst(presentationOfProject.entity.name.singular)}`,
  };

  const createPageHeader = (
    project: NonNullable<typeof projectQuery.data>,
  ) => ({
    pageTitle: `Edit ${project.name}`,
  });

  const { pageTitle } = (() => {
    switch (projectQuery.status) {
      case "error": {
        if (isNotFoundErrorOfProject(projectQuery.error)) {
          return defaultPageHeader;
        }

        const project = projectQuery.data ?? null;

        return project === null ? defaultPageHeader : createPageHeader(project);
      }

      case "success": {
        return createPageHeader(projectQuery.data);
      }

      case "pending":
      default: {
        return defaultPageHeader;
      }
    }
  })();

  return (
    <Page
      propsOfHeader={{
        propsOfHeadingSection: {
          title: pageTitle,
        },
      }}
    >
      <EntityQueryBoundary
        domainQuery={projectQuery}
        entityNameInSingular={presentationOfProject.entity.name.singular}
        idOfRecord={idOfProject}
        isNotFoundError={isNotFoundErrorOfProject}
        notFoundFallback={<NotFoundPage />}
      >
        {(loadedProject) => (
          <EditFormOfProject key={loadedProject.id} project={loadedProject} />
        )}
      </EntityQueryBoundary>
    </Page>
  );
};

export { EditPageOfProject };
