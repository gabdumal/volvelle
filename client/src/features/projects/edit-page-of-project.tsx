import { Link, useParams } from "react-router";

import { EntityQueryBoundary } from "@/components/entity/entity-query-boundary";
import { NotFoundEntity } from "@/components/entity/not-found-entity";
import { Page } from "@/components/page/page";

import { isNotFoundErrorOfProject } from "./api/api-of-project";
import { useGetQueryOfProject } from "./api/queries-of-project";
import { EditFormOfProject } from "./components/edit-form-of-project";
import {
  pathsOfProject,
  presentationOfProject,
} from "./presentation/presentation-of-project";

const EditPageOfProject = () => {
  const { idOfProject } = useParams<{ idOfProject: string }>();
  const projectQuery = useGetQueryOfProject(idOfProject);

  const defaultPageHeader = {
    pageTitle: `Edit ${presentationOfProject.entity.name.singular}`,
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
          subtitle: "Update this project's name and description.",
          title: pageTitle,
        },
      }}
    >
      <EntityQueryBoundary
        domainQuery={projectQuery}
        entityNameInSingular={presentationOfProject.entity.name.singular}
        idOfRecord={idOfProject}
        isNotFoundError={isNotFoundErrorOfProject}
        notFoundFallback={
          <NotFoundEntity
            entityNameInPlural={presentationOfProject.entity.name.plural}
            entityNameInSingular={presentationOfProject.entity.name.singular}
            propsOfButton={{
              render: <Link to={pathsOfProject.collection} />,
            }}
          />
        }
      >
        {(loadedProject) => (
          <EditFormOfProject key={loadedProject.id} project={loadedProject} />
        )}
      </EntityQueryBoundary>
    </Page>
  );
};

export { EditPageOfProject };
