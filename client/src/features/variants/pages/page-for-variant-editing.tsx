import type { ReactNode } from "react";

import { useNavigate } from "@tanstack/react-router";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { FormOfVariantAnnotations } from "@/features/variants/forms/form-of-variant-annotations";

interface PropsOfPageForVariantEditing {
  breadcrumbs: ReactNode;
  idOfProject: string;
  idOfPrototype: string;
  variant: DtoOfVariant;
}

const PageForVariantEditing = ({
  breadcrumbs,
  idOfProject,
  idOfPrototype,
  variant,
}: PropsOfPageForVariantEditing) => {
  const navigate = useNavigate({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit",
  });

  const navigateToVariantDetails = async (idOfVariant: string): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype, idOfVariant },
      search: (previous) => ({ ...previous, tab: "variants" }),
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
    });
  };

  return (
    <FormOfVariantAnnotations
      breadcrumbs={breadcrumbs}
      key={variant.id}
      onCancel={async () => {
        await navigateToVariantDetails(variant.id);
      }}
      onSuccess={async (updatedVariant) => {
        await navigateToVariantDetails(updatedVariant.id);
      }}
      variant={variant}
    />
  );
};

export { PageForVariantEditing };
export type { PropsOfPageForVariantEditing };
