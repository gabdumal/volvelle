import { useParams } from "react-router";

import { EntityQueryBoundary } from "@/components/entity/entity-query-boundary";
import { Page } from "@/components/page/page";
import { NotFoundPage } from "@/features/not-found";
import { useProjectQuery } from "@/features/projects/api/project-queries";
import { isProjectNotFoundError } from "@/features/projects/api/projects";
import { EditProjectForm } from "@/features/projects/components/edit-project-form";
import { presentationOfProject } from "@/features/projects/presentation/presentation";
import { capitalizeFirst } from "@/lib/capitalize";

const EditProject = () => {
  const { idOfProject } = useParams<{ idOfProject: string }>();
  const projectQuery = useProjectQuery(idOfProject);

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
        if (isProjectNotFoundError(projectQuery.error)) {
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
        isNotFoundError={isProjectNotFoundError}
        notFoundFallback={<NotFoundPage />}
      >
        {(loadedProject) => (
          <EditProjectForm key={loadedProject.id} project={loadedProject} />
        )}
      </EntityQueryBoundary>
    </Page>
  );
};

export { EditProject };
