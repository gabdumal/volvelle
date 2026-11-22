import { IconPencil } from "@tabler/icons-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";

import { DeleteEntityDialog } from "@/components/entity/delete-entity-dialog";
import { Page } from "@/components/page/page";
import { Section } from "@/components/page/section";
import { Button } from "@/components/ui/button";
import { emptyText } from "@/lib/definitions";

import { useDeleteMutationOfProject } from "../api/mutations-of-project";
import { useRouteContextOfProject } from "../components/route-boundary-of-project";
import {
  pathsOfProject,
  presentationOfProject,
} from "../presentation/presentation-of-project";

const DetailPageOfProject = () => {
  const project = useRouteContextOfProject();
  const navigate = useNavigate();
  const deleteProjectMutation = useDeleteMutationOfProject();
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const description =
    project.description.length > emptyText
      ? project.description
      : "No description provided.";

  return (
    <Page
      propsOfHeader={{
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
            nameOfEntityInPlural={presentationOfProject.entity.name.plural}
            nameOfEntityInSingular={presentationOfProject.entity.name.singular}
            idOfRecord={project.id}
            isDeleteDialogOpen={isDeleteDialogOpen}
            isDeleting={deleteProjectMutation.isPending}
            key={`delete-${presentationOfProject.routeName}-button`}
            nameOfRecord={project.name}
            navigate={navigate}
            setIsDeleteDialogOpen={setIsDeleteDialogOpen}
            toList={pathsOfProject.list}
          />,
        ],
        propsOfHeadingSection: {
          subtitle: "Review this project's details.",
          title: project.name,
        },
      }}
    >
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
    </Page>
  );
};

export { DetailPageOfProject };
