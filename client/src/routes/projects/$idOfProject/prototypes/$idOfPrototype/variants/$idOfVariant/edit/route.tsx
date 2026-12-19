import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  useNavigate,
} from "@tanstack/react-router";

import type { VariantInPrototypeList } from "@/shared/api/generated/variants/commands";

import { DEFINITION_OF_VARIANT } from "@/features/variants/data-access/definition-of-variant";
import {
  useUpdateActivationMutationOfVariant,
  useUpdateAnnotationsMutationOfVariant,
} from "@/features/variants/data-access/mutations-of-variant";
import { getValuesOfFormOfVariant } from "@/features/variants/forms/schemas/schema-of-form-of-variant";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { StateOfMissingVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/state-of-missing-variant";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { FormOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/-shared/form-of-variant";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { EMPTY } from "@/shared/lib/utils";
import { PageForEntityLoadError } from "@/shared/router/page-for-entity-load-error";

interface PropsOfPageToEditVariant {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  variant: VariantInPrototypeList;
}

const PageToEditVariant = ({ ancestors, idOfProject, variant }: PropsOfPageToEditVariant) => {
  const mutationOfActivation = useUpdateActivationMutationOfVariant();
  const mutationOfAnnotations = useUpdateAnnotationsMutationOfVariant();
  const { idOfPrototype } = variant;
  const navigate = useNavigate({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit",
  });

  const submit = async (values: ReturnType<typeof getValuesOfFormOfVariant>) => {
    const updatedVariant = await mutationOfAnnotations.mutateAsync({
      idOfPrototype: variant.idOfPrototype,
      idOfVariant: variant.id,
      name: values.name.trim().length > EMPTY ? values.name.trim() : null,
      notes: values.notes,
    });
    const isActive = values.activation === "included";

    if (isActive !== variant.isActive) {
      await mutationOfActivation.mutateAsync({
        idOfPrototype: variant.idOfPrototype,
        updates: [{ idOfVariant: variant.id, isActive }],
      });
    }

    return updatedVariant;
  };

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
      width="limited"
    >
      <FormOfVariant
        defaultValues={getValuesOfFormOfVariant(variant)}
        key={variant.id}
        mode="edit"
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

const StateOfMissingVariantRoute = () => {
  const { idOfProject, idOfPrototype } = RouteOfVariant.useParams();
  return (
    <Page contentLayout="centered">
      <StateOfMissingVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
    </Page>
  );
};

const ViewToEditVariant = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { project, prototype, variant } = useVariantRouteContext({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });

  if (typeof variant === "undefined") {
    return <StateOfMissingVariantRoute />;
  }

  return (
    <PageToEditVariant
      ancestors={createAncestorsOfVariant(project, prototype, {
        id: variant.id,
        label: labelOfVariant(variant),
      })}
      idOfProject={idOfProject}
      variant={variant}
    />
  );
};

const ErrorStateForRouteToEditVariant = ({ error }: ErrorComponentProps) => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();

  return (
    <PageForEntityLoadError
      definitionOfEntity={DEFINITION_OF_VARIANT}
      error={error}
      nameOfEntity={DEFINITION_OF_VARIANT.names.singular}
      returnToParent={{
        nameOfParent: "variant",
        renderLinkToParent: (
          <Link
            params={{ idOfProject, idOfPrototype, idOfVariant }}
            search={(previous) => ({ ...previous, tab: "variants" })}
            to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant"
          />
        ),
      }}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit",
)({
  component: ViewToEditVariant,
  errorComponent: ErrorStateForRouteToEditVariant,
  notFoundComponent: StateOfMissingVariantRoute,
});

export { Route };
