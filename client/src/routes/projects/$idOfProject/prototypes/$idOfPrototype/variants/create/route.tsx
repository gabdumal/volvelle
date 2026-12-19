import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  useLoaderData,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";

import type { ResponseOfVariantCreationRequirements_Serialize } from "@/shared/api/generated/variants/commands";

import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { useCreateVariantMutationOfVariant } from "@/features/variants/data-access/mutations-of-variant";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { createDefaultValuesOfFormOfVariantCreation } from "@/features/variants/forms/schemas/schema-of-form-of-variant";
import { Route as RouteOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { FormOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/-shared/form-of-variant";
import { createAncestorsOfPrototype } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";

interface PropsOfPageToCreateVariant {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  requirements: ResponseOfVariantCreationRequirements_Serialize;
}

const PageToCreateVariant = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  requirements,
}: PropsOfPageToCreateVariant) => {
  const mutation = useCreateVariantMutationOfVariant();
  const navigate = useNavigate({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/create",
  });

  const navigateToVariant = async (idOfVariant: string): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype, idOfVariant },
      search: (previous) => ({ ...previous, tab: "variants" }),
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
    });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Create variant" />}
      title="Create variant"
      width="limited"
    >
      <FormOfVariant
        defaultValues={createDefaultValuesOfFormOfVariantCreation(requirements)}
        mode="create"
        onCancel={async () => {
          await navigate({
            params: { idOfProject, idOfPrototype },
            search: (previous) => ({ ...previous, tab: "variants" }),
            to: "/projects/$idOfProject/prototypes/$idOfPrototype",
          });
        }}
        onOpenExistingVariant={async (variant) => {
          await navigateToVariant(variant.id);
        }}
        onSuccess={async (variant) => {
          await navigateToVariant(variant.id);
        }}
        requirements={requirements}
        submit={async (request) => await mutation.mutateAsync(request)}
      />
    </Page>
  );
};

const ViewToCreateVariant = () => {
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();
  const requirements = useLoaderData({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/create",
  });
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const { data: prototype } = useSuspenseQuery(
    queriesOfPrototype.detail(idOfProject, idOfPrototype),
  );

  return (
    <PageToCreateVariant
      ancestors={createAncestorsOfPrototype(project, prototype)}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      requirements={requirements}
    />
  );
};

const ErrorStateForRouteToCreateVariant = ({ error }: ErrorComponentProps) => {
  const router = useRouter();
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();

  return (
    <Page contentLayout="centered">
      <StateOfDataLoadingError
        description="The options needed to create a variant could not be loaded. Try again or return to the prototype."
        error={error}
        onRetry={async () => {
          await router.invalidate();
        }}
        returnToParent={{
          nameOfParent: "prototype",
          renderLinkToParent: (
            <Link
              params={{ idOfProject, idOfPrototype }}
              search={(previous) => ({ ...previous, tab: "variants" })}
              to="/projects/$idOfProject/prototypes/$idOfPrototype"
            />
          ),
        }}
        title="Variant creation requirements unavailable"
      />
    </Page>
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/variants/create")({
  component: ViewToCreateVariant,
  errorComponent: ErrorStateForRouteToCreateVariant,
  loader: async ({ context, params }) =>
    await context.queryClient.query(queriesOfVariant.creationRequirements(params.idOfPrototype)),
});

export { Route };
