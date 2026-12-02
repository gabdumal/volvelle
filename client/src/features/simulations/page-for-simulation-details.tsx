import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { SectionOfSimulationDetails } from "@/features/simulations/components/section-of-simulation-details";
import { PageForVariantSimulation } from "@/features/simulations/page-for-variant-simulation";
import { labelOfVariant } from "@/features/variants/utilities-of-variant";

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
  <PageForVariantSimulation
    breadcrumbsCurrent="Simulation details"
    project={project}
    prototype={prototype}
    subtitle={`Trial execution and results for ${labelOfVariant(variant)}.`}
    title="Simulation details"
    variant={variant}
  >
    <SectionOfSimulationDetails idOfSimulation={idOfSimulation} idOfVariant={variant.id} />
  </PageForVariantSimulation>
);

export { PageForSimulationDetails };
