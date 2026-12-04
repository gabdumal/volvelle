import type { PropsWithChildren } from "react";

import { IconPencil } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { SectionOfVariantConfiguration } from "@/features/variants/views/section-of-variant-configuration";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";
import { Button } from "@/shared/components/ui/button";

interface PropsOfPageForVariantDetails extends PropsWithChildren {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  variant: DtoOfVariant;
}

const PageForVariantDetails = ({
  ancestors,
  children,
  idOfProject,
  variant,
}: PropsOfPageForVariantDetails) => {
  const labelOfVariantForPage = labelOfVariant(variant);

  return (
    <Page
      actions={
        <Button
          nativeButton={false}
          render={
            <Link
              params={{
                idOfProject,
                idOfPrototype: variant.idOfPrototype,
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
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current={labelOfVariantForPage} />}
      title={labelOfVariantForPage}
      width="full"
    >
      <SectionOfResourceDetails notes={variant.notes} />
      <SectionOfVariantConfiguration variant={variant} />
      {children}
    </Page>
  );
};

export { PageForVariantDetails };
export type { PropsOfPageForVariantDetails };
