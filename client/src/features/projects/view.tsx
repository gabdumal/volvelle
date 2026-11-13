import { IconPencil } from "@tabler/icons-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { DeleteEntityDialog } from "@/components/entity/delete-entity-dialog";
import { EntityQueryBoundary } from "@/components/entity/entity-query-boundary";
import { Page } from "@/components/page/page";
import { Section } from "@/components/page/section";
import { Button } from "@/components/ui/button";
import { NotFoundPage } from "@/features/not-found";
import { capitalizeFirst } from "@/lib/capitalize";
import { emptyText } from "@/lib/definitions";

import { useDeleteProjectMutation } from "./api/project-mutations";
import { useProjectQuery } from "./api/project-queries";
import { isProjectNotFoundError } from "./api/projects";
import { definitionsOfProject } from "./lib/definitions";

const ViewProject = () => {
  const { idOfProject } = useParams<{ idOfProject: string }>();
  const navigate = useNavigate();
  const projectQuery = useProjectQuery(idOfProject);
  const deleteProjectMutation = useDeleteProjectMutation();

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const defaultPageHeader = {
    buttons: [],
    pageTitle: capitalizeFirst(definitionsOfProject.entity.name.singular),
  };

  const createPageHeader = (
    project: NonNullable<typeof projectQuery.data>,
  ) => ({
    buttons: [
      <Button
        key={`edit-${definitionsOfProject.routeName}-button`}
        nativeButton={false}
        render={
          <Link to={`/${definitionsOfProject.routeName}/${project.id}/edit`} />
        }
        size="sm"
        variant="outline"
      >
        <IconPencil />
        Edit
      </Button>,
      <DeleteEntityDialog
        definitionsOfDomain={definitionsOfProject}
        deleteProjectMutation={deleteProjectMutation}
        idOfRecord={project.id}
        isDeleteDialogOpen={isDeleteDialogOpen}
        key={`delete-${definitionsOfProject.routeName}-button`}
        nameOfRecord={project.name}
        navigate={navigate}
        setIsDeleteDialogOpen={setIsDeleteDialogOpen}
      />,
    ],
    pageTitle: project.name,
  });

  const { buttons, pageTitle } = (() => {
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
        buttons,
        propsOfHeadingSection: {
          title: pageTitle,
        },
      }}
    >
      <EntityQueryBoundary
        domainQuery={projectQuery}
        entityNameInSingular={definitionsOfProject.entity.name.singular}
        idOfRecord={idOfProject}
        isNotFoundError={isProjectNotFoundError}
        notFoundFallback={<NotFoundPage />}
      >
        {(loadedProject) => {
          const description =
            loadedProject.description.length > emptyText
              ? loadedProject.description
              : "No description provided.";

          return (
            <Section
              propsOfHeader={{
                propsOfHeadingSection: {
                  level: "h2",
                  title: "Description",
                },
              }}
            >
              <p>{description}</p>
            </Section>
          );
        }}
      </EntityQueryBoundary>
    </Page>
  );
};

export { ViewProject };
