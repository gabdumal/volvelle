import type { ReactNode } from "react";

import { Link } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { Page } from "@/shared/components/layout/page";
import { Button } from "@/shared/components/ui/button";

interface PropsOfPageForVariantSimulation {
  breadcrumbsCurrent: string;
  children: ReactNode;
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  subtitle: string;
  title: string;
  variant: DtoOfVariant;
}

const PageForVariantSimulation = ({
  breadcrumbsCurrent,
  children,
  project,
  prototype,
  subtitle,
  title,
  variant,
}: PropsOfPageForVariantSimulation) => (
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
        current={breadcrumbsCurrent}
        project={project}
        prototype={prototype}
        variant={variant}
      />
    }
    subtitle={subtitle}
    title={title}
    width="full"
  >
    {children}
  </Page>
);

export { PageForVariantSimulation };
