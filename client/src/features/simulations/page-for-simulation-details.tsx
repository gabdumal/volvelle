import { IconPencil } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { SectionOfSimulationDetails } from "@/features/simulations/components/section-of-simulation-details";
import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { labelOfVariant } from "@/features/variants/utilities-of-variant";
import { Page } from "@/shared/components/layout/page";
import { Button } from "@/shared/components/ui/button";

interface PropsOfPageForSimulationDetails {
  idOfSimulation: string;
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  variant: DtoOfVariant;
}

const PageForSimulationDetails = ({
  idOfSimulation,
  project,
  prototype,
  variant,
}: PropsOfPageForSimulationDetails) => (
  <Page
    actions={
      <Button
        nativeButton={false}
        render={
          <Link
            params={{
              idOfProject: project.id,
              idOfPrototype: prototype.id,
              idOfSimulation,
              idOfVariant: variant.id,
            }}
            to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit"
          />
        }
        size="sm"
        variant="outline"
      >
        <IconPencil aria-hidden="true" />
        Edit
      </Button>
    }
    breadcrumbs={
      <BreadcrumbsOfVariant
        current="Simulation details"
        project={project}
        prototype={prototype}
        variant={variant}
      />
    }
    subtitle={`Trial execution and results for ${labelOfVariant(variant)}.`}
    title="Simulation details"
    width="full"
  >
    <SectionOfSimulationDetails idOfSimulation={idOfSimulation} idOfVariant={variant.id} />
  </Page>
);

export { PageForSimulationDetails };
