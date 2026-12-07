import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  useNavigate,
} from "@tanstack/react-router";

import type {
  ResponseOfVariantUpdate,
  VariantInPrototypeList,
} from "@/shared/api/generated/variants/commands";

import { ErrorFromVariantApi } from "@/features/variants/data-access/api-of-variant";
import { DEFINITION_OF_VARIANT } from "@/features/variants/data-access/definition-of-variant";
import { useUpdateAnnotationsMutationOfVariant } from "@/features/variants/data-access/mutations-of-variant";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import {
  FIELDS_OF_FORM_OF_VARIANT_ANNOTATIONS,
  type FieldOfFormOfVariantAnnotations,
  SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS,
  type ValuesOfFormOfVariantAnnotations,
  getValuesOfFormOfVariantAnnotations,
} from "@/features/variants/forms/schemas/schema-of-form-of-variant-annotations";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { StateOfMissingVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/state-of-missing-variant";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { Page } from "@/shared/components/layout/page";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";
import { EMPTY } from "@/shared/lib/utils";
import { ErrorComponentOfEntity } from "@/shared/router/error-component-of-entity";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

interface PropsOfFormOfVariantAnnotations {
  defaultValues: ValuesOfFormOfVariantAnnotations;
  onCancel: () => Promise<unknown>;
  onSuccess: (variant: ResponseOfVariantUpdate) => Promise<unknown>;
  submit: (values: ValuesOfFormOfVariantAnnotations) => Promise<ResponseOfVariantUpdate>;
}

const FormOfVariantAnnotations = ({
  defaultValues,
  onCancel,
  onSuccess,
  submit,
}: PropsOfFormOfVariantAnnotations) => {
  const form = useFormForEntity<
    ValuesOfFormOfVariantAnnotations,
    ResponseOfVariantUpdate,
    FieldOfFormOfVariantAnnotations
  >({
    allowedFields: FIELDS_OF_FORM_OF_VARIANT_ANNOTATIONS,
    defaultValues,
    getNameOfRecord: labelOfVariant,
    getServerFieldError: (error) =>
      error instanceof ErrorFromVariantApi
        ? { field: error.field ?? null, message: error.message }
        : null,
    mode: "edit",
    namesOfEntity: DEFINITION_OF_VARIANT.names,
    onSuccess,
    submit,
    validator: SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS,
  });

  return (
    <form.AppForm>
      <form.FormForEntity
        mode="edit"
        namesOfEntity={DEFINITION_OF_VARIANT.names}
        onCancel={onCancel}
      >
        <FieldSetOfForm title="Definitions">
          <form.AppField name="name">
            {(field) => (
              <field.FieldForText
                label="Name (optional)"
                maxGraphemes={RULES_OF_VARIANT.name.maxGraphemes}
                placeholder="Add a name"
              />
            )}
          </form.AppField>
          <form.AppField name="notes">
            {(field) => (
              <field.FieldForTextarea
                label="Notes"
                maxGraphemes={RULES_OF_VARIANT.notes.maxGraphemes}
                placeholder="Add context about this variant…"
              />
            )}
          </form.AppField>
        </FieldSetOfForm>
      </form.FormForEntity>
    </form.AppForm>
  );
};

interface PropsOfPageForVariantEditing {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  onRetryContext: () => Promise<void>;
  refreshErrorOfContext: Error | null;
  variant: VariantInPrototypeList;
}

const PageForVariantEditing = ({
  ancestors,
  idOfProject,
  onRetryContext,
  refreshErrorOfContext,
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
      {refreshErrorOfContext === null ? null : (
        <DataRefreshWarning
          description="The latest project, prototype, or variant information could not be loaded. Previously loaded information remains available and may be out of date."
          error={refreshErrorOfContext}
          headingLevel="h2"
          onRetry={onRetryContext}
        />
      )}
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

const ID_OF_ROUTE_FOR_VARIANT_EDIT =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit" as const;

const StateOfMissingVariantRoute = () => {
  const { idOfProject, idOfPrototype } = RouteOfVariant.useParams();
  return (
    <PageWithCenteredContent>
      <StateOfMissingVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
    </PageWithCenteredContent>
  );
};

const RouteViewForVariantEditing = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { project, prototype, refreshErrorOfContext, retryContext, variant } =
    useVariantRouteContext({
      idOfProject,
      idOfPrototype,
      idOfVariant,
    });

  if (typeof variant === "undefined") {
    return (
      <PageWithCenteredContent>
        <StateOfMissingVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
      </PageWithCenteredContent>
    );
  }

  return (
    <PageForVariantEditing
      ancestors={createAncestorsOfVariant(project, prototype, {
        id: variant.id,
        label: labelOfVariant(variant),
      })}
      idOfProject={idOfProject}
      onRetryContext={retryContext}
      refreshErrorOfContext={refreshErrorOfContext}
      variant={variant}
    />
  );
};

const ErrorStateForVariantEditingRoute = ({ error }: ErrorComponentProps) => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();

  return (
    <ErrorComponentOfEntity
      definitionOfEntity={DEFINITION_OF_VARIANT}
      error={error}
      idOfRoute={ID_OF_ROUTE_FOR_VARIANT_EDIT}
      nameOfEntity={DEFINITION_OF_VARIANT.names.singular}
      optionsOfQuery={queriesOfVariant.list(idOfPrototype)}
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
  component: RouteViewForVariantEditing,
  errorComponent: ErrorStateForVariantEditingRoute,
  loader: loaderForStateOfDevelopmentRoute(ID_OF_ROUTE_FOR_VARIANT_EDIT),
  notFoundComponent: StateOfMissingVariantRoute,
});

export { Route };
