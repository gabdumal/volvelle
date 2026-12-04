import type { PropsWithChildren, ReactNode } from "react";

import { IconPencil } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { SectionOfVariantConfiguration } from "@/features/variants/components/section-of-variant-configuration";
import { labelOfVariant } from "@/features/variants/utilities-of-variant";
import { PageForResourceDetails } from "@/shared/components/resources/page-for-resource-details";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";
import { Button } from "@/shared/components/ui/button";

interface PropsOfPageForVariantDetails extends PropsWithChildren {
  breadcrumbs: ReactNode;
  idOfProject: string;
  idOfPrototype: string;
  variant: DtoOfVariant;
}

const PageForVariantDetails = ({
  breadcrumbs,
  children,
  idOfProject,
  idOfPrototype,
  variant,
}: PropsOfPageForVariantDetails) => {
  const labelOfVariantForPage = labelOfVariant(variant);

  return (
    <PageForResourceDetails
      actions={
        <Button
          nativeButton={false}
          render={
            <Link
              params={{
                idOfProject,
                idOfPrototype,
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
      breadcrumbs={breadcrumbs}
      title={labelOfVariantForPage}
    >
      <SectionOfResourceDetails notes={variant.notes} />
      <SectionOfVariantConfiguration variant={variant} />
      {children}
    </PageForResourceDetails>
  );
};

export { PageForVariantDetails };
export type { PropsOfPageForVariantDetails };
