import { useNavigate } from "@tanstack/react-router";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { useUpdateAnnotationsMutationOfVariant } from "@/features/variants/data-access/mutations-of-variant";
import { FormOfVariantAnnotations } from "@/features/variants/forms/form-of-variant-annotations";
import {
  type ValuesOfFormOfVariantAnnotations,
  getValuesOfFormOfVariantAnnotations,
} from "@/features/variants/forms/schemas/schema-of-form-of-variant-annotations";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfPageForVariantEditing {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  variant: DtoOfVariant;
}

const PageForVariantEditing = ({
  ancestors,
  idOfProject,
  variant,
}: PropsOfPageForVariantEditing) => {
  const mutation = useUpdateAnnotationsMutationOfVariant();
  const { idOfPrototype } = variant;
  const navigate = useNavigate({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit",
  });

  const submit = async (values: ValuesOfFormOfVariantAnnotations) =>
    await mutation.mutateAsync({
      idOfPrototype: variant.idOfPrototype,
      idOfVariant: variant.id,
      name: values.name.trim().length > EMPTY ? values.name.trim() : null,
      notes: values.notes,
    });

  const navigateToVariantDetails = async (idOfVariant: string): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype, idOfVariant },
      search: (previous) => ({ ...previous, tab: "variants" }),
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
    });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Edit variant" />}
      title="Edit variant"
    >
      <FormOfVariantAnnotations
        defaultValues={getValuesOfFormOfVariantAnnotations(variant)}
        key={variant.id}
        onCancel={async () => {
          await navigateToVariantDetails(variant.id);
        }}
        onSuccess={async (updatedVariant) => {
          await navigateToVariantDetails(updatedVariant.id);
        }}
        submit={submit}
      />
    </Page>
  );
};

export { PageForVariantEditing };
export type { PropsOfPageForVariantEditing };
