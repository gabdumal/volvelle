import { IconPencil } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { NAMES_OF_PROJECT } from "@/shared/api/generated/projects/names";
import { NAMES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/names";
import { DetailPage } from "@/shared/components/details/detail-page";
import { ButtonsContainer } from "@/shared/components/layout/buttons-container";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfPageForProjectDetail {
  project: DtoOfProject;
}

const PageForProjectDetail = ({ project }: PropsOfPageForProjectDetail) => (
  <DetailPage
    actions={
      <>
        <Button
          key="edit"
          nativeButton={false}
          render={<Link params={{ idOfProject: project.id }} to="/projects/$idOfProject/edit" />}
          size="sm"
          variant="outline"
        >
          <IconPencil />
          Edit
        </Button>
      </>
    }
    entity={project}
    subtitle="Review this project's details."
  >
    <Section title="Notes">
      <p>{project.notes.length > EMPTY ? project.notes : "No notes provided."}</p>
    </Section>
    <Section
      subtitle={`Explore the source ${NAMES_OF_PROTOTYPE.plural} belonging to this ${NAMES_OF_PROJECT.singular}.`}
      title={capitalizeFirst(NAMES_OF_PROTOTYPE.plural)}
    >
      <ButtonsContainer>
        <Button
          nativeButton={false}
          // TODO: Create prototype pages
          render={<Link params={{ idOfProject: project.id }} to="/" />}
          size="sm"
        >
          Open {NAMES_OF_PROTOTYPE.plural}
        </Button>
      </ButtonsContainer>
    </Section>
  </DetailPage>
);

export { PageForProjectDetail };
