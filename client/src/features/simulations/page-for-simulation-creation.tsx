import type { ReactNode } from "react";

import { Link } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { labelOfVariant } from "@/features/variants/utilities-of-variant";
import { Page } from "@/shared/components/layout/page";
import { Button } from "@/shared/components/ui/button";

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
    actions={
      <Button
        nativeButton={false}
        render={
          <Link
            params={{
              idOfProject: project.id,
              idOfPrototype: prototype.id,
              idOfVariant: variant.id,
            }}
            to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant"
          />
        }
        size="sm"
        variant="outline"
      >
        Back to variant
      </Button>
    }
    breadcrumbs={
      <BreadcrumbsOfVariant
        current="New simulation"
        project={project}
        prototype={prototype}
        variant={variant}
      />
    }
    subtitle={`Create a simulation for ${labelOfVariant(variant)}. Its trials will be added to the global FIFO queue.`}
    title="New simulation"
    width="full"
  >
    {children}
  </Page>
);

export { PageForSimulationCreation };
