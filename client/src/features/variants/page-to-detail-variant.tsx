import { IconPencil } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { VariantConfigurationSection } from "@/features/variants/components/variant-configuration-section";
import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { labelOfVariant } from "@/features/variants/variant.utils";
import { Page } from "@/shared/components/layout/page";
import { ResourceDetailsSection } from "@/shared/components/resources/resource-details-section";
import { Button } from "@/shared/components/ui/button";

interface PropsOfPageToDetailVariant {
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  variant: DtoOfVariant;
}

const PageToDetailVariant = ({ project, prototype, variant }: PropsOfPageToDetailVariant) => {
  const variantLabel = labelOfVariant(variant);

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
        <BreadcrumbsOfVariant current={variantLabel} project={project} prototype={prototype} />
      }
      subtitle="Variant details, compiled configuration, and Ludii provenance."
      title={variantLabel}
      width="full"
    >
      <div className="flex min-w-0 flex-col gap-4">
        <ResourceDetailsSection notes={variant.notes} />
        <VariantConfigurationSection variant={variant} />
      </div>
    </Page>
  );
};

export { PageToDetailVariant };
export type { PropsOfPageToDetailVariant };
