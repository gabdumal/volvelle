import { IconPencil } from "@tabler/icons-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { DeleteEntityDialog } from "@/components/entity/delete-entity-dialog";
import { EntityQueryBoundary } from "@/components/entity/entity-query-boundary";
import { NotFoundEntity } from "@/components/entity/not-found-entity";
import { Page } from "@/components/page/page";
import { Section } from "@/components/page/section";
import { Button } from "@/components/ui/button";
import { capitalizeFirst } from "@/lib/capitalize";
import { emptyText } from "@/lib/definitions";

import { isNotFoundErrorOfProject } from "./api/api-of-project";
import { useDeleteMutationOfProject } from "./api/mutations-of-project";
import { useGetQueryOfProject } from "./api/queries-of-project";
import {
  pathsOfProject,
  presentationOfProject,
} from "./presentation/presentation-of-project";

const DetailPageOfProject = () => {
  const { idOfProject } = useParams<{ idOfProject: string }>();
  const navigate = useNavigate();
  const projectQuery = useGetQueryOfProject(idOfProject);
  const deleteProjectMutation = useDeleteMutationOfProject();

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const defaultPageHeader = {
    buttons: [],
    pageTitle: capitalizeFirst(presentationOfProject.entity.name.singular),
  };

  const createPageHeader = (
    project: NonNullable<typeof projectQuery.data>,
  ) => ({
    buttons: [
      <Button
        key={`edit-${presentationOfProject.routeName}-button`}
        nativeButton={false}
        render={<Link to={pathsOfProject.edit(project.id)} />}
        size="sm"
        variant="outline"
      >
        <IconPencil />
        Edit
      </Button>,
      <DeleteEntityDialog
        deleteRecord={(id, callbacks) => {
          deleteProjectMutation.mutate(id, callbacks);
        }}
        entityNameInPlural={presentationOfProject.entity.name.plural}
        entityNameInSingular={presentationOfProject.entity.name.singular}
        idOfRecord={project.id}
        isDeleteDialogOpen={isDeleteDialogOpen}
        isDeleting={deleteProjectMutation.isPending}
        key={`delete-${presentationOfProject.routeName}-button`}
        nameOfRecord={project.name}
        navigate={navigate}
        routeName={presentationOfProject.routeName}
        setIsDeleteDialogOpen={setIsDeleteDialogOpen}
      />,
    ],
    pageTitle: project.name,
  });

  const { buttons, pageTitle } = (() => {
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
        buttons,
        propsOfHeadingSection: {
          subtitle: "Review this project's details.",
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

export { DetailPageOfProject };
