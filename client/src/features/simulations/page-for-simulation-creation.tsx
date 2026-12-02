import type { ReactNode } from "react";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { labelOfVariant } from "@/features/variants/utilities-of-variant";
import { Page } from "@/shared/components/layout/page";

interface PropsOfPageForSimulationCreation {
  children: ReactNode;
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  variant: DtoOfVariant;
}

const PageForSimulationCreation = ({
  children,
  project,
  prototype,
  variant,
}: PropsOfPageForSimulationCreation) => (
  <Page
    breadcrumbs={
      <BreadcrumbsOfVariant
        current="Create simulation"
        project={project}
        prototype={prototype}
        variant={variant}
      />
    }
    subtitle={`Create a simulation for ${labelOfVariant(variant)}. Its trials will be added to the global FIFO queue.`}
    title="Create simulation"
  >
    {children}
  </Page>
);

export { PageForSimulationCreation };
