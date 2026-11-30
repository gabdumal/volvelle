import { useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { FormOfVariantAnnotations } from "@/features/variants/forms/form-of-variant-annotations";
import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";

interface PropsOfPageForVariantEditing {
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  variant: DtoOfVariant;
}

const PageForVariantEditing = ({ project, prototype, variant }: PropsOfPageForVariantEditing) => {
  const navigate = useNavigate({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit",
  });

  const handleSuccess = async (updatedVariant: DtoOfVariant): Promise<void> => {
    await navigate({
      params: {
        idOfProject: project.id,
        idOfPrototype: prototype.id,
        idOfVariant: updatedVariant.id,
      },
      search: (previous) => ({ ...previous, tab: "variants" }),
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
    });
  };

  return (
    <FormOfVariantAnnotations
      breadcrumbs={
        <BreadcrumbsOfVariant
          current="Edit variant"
          project={project}
          prototype={prototype}
          variant={variant}
        />
      }
      key={variant.id}
      onCancel={async () => {
        await navigate({
          params: {
            idOfProject: project.id,
            idOfPrototype: prototype.id,
            idOfVariant: variant.id,
          },
          search: (previous) => ({ ...previous, tab: "variants" }),
          to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
        });
      }}
      onSuccess={handleSuccess}
      variant={variant}
    />
  );
};

export { PageForVariantEditing };
export type { PropsOfPageForVariantEditing };
