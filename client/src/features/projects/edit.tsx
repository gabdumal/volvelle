import { useParams } from "react-router";

import { EntityQueryBoundary } from "@/components/entity/entity-query-boundary";
import { Page } from "@/components/page/page";
import { NotFoundPage } from "@/features/not-found";
import { useProjectQuery } from "@/features/projects/api/project-queries";
import { isProjectNotFoundError } from "@/features/projects/api/projects";
import { EditProjectForm } from "@/features/projects/components/edit-project-form";
import { definitionsOfProject } from "@/features/projects/lib/definitions";
import { capitalizeFirst } from "@/lib/capitalize";

const EditProject = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const projectQuery = useProjectQuery(projectId);
  const project =
    projectQuery.isError && isProjectNotFoundError(projectQuery.error)
      ? undefined
      : projectQuery.data;
  const defaultPageTitle = `Edit ${capitalizeFirst(definitionsOfProject.entity.name.singular)}`;
  const pageTitle = project ? `Edit ${project.name}` : defaultPageTitle;

  return (
    <Page
      propsOfHeader={{
        propsOfHeadingSection: {
          title: pageTitle,
        },
      }}
    >
      <EntityQueryBoundary
        entityId={projectId}
        isNotFoundError={isProjectNotFoundError}
        itemNameInSingular={definitionsOfProject.entity.name.singular}
        notFoundFallback={<NotFoundPage />}
        query={projectQuery}
      >
        {(project) => <EditProjectForm key={project.id} project={project} />}
      </EntityQueryBoundary>
    </Page>
  );
};

export { EditProject };
