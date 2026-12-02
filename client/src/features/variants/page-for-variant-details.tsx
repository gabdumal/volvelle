import { IconPencil } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { SectionOfSimulationsForVariant } from "@/features/simulations/components/section-of-simulations-for-variant";
import { SectionOfVariantConfiguration } from "@/features/variants/components/section-of-variant-configuration";
import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { labelOfVariant } from "@/features/variants/utilities-of-variant";
import { Page } from "@/shared/components/layout/page";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";
import { Button } from "@/shared/components/ui/button";

interface PropsOfPageForVariantDetails {
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  variant: DtoOfVariant;
}

const PageForVariantDetails = ({ project, prototype, variant }: PropsOfPageForVariantDetails) => {
  const labelOfVariantForPage = labelOfVariant(variant);

  return (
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
              search={(previous) => ({ ...previous, tab: "variants" })}
              to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit"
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
          current={labelOfVariantForPage}
          project={project}
          prototype={prototype}
        />
      }
      subtitle="Variant details, compiled configuration, and Ludii provenance."
      title={labelOfVariantForPage}
      width="full"
    >
      <SectionOfResourceDetails notes={variant.notes} />
      <SectionOfVariantConfiguration variant={variant} />
      <SectionOfSimulationsForVariant
        idOfProject={project.id}
        idOfPrototype={prototype.id}
        idOfVariant={variant.id}
      />
    </Page>
  );
};

export { PageForVariantDetails };
export type { PropsOfPageForVariantDetails };
