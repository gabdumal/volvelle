import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";

import type { VariantInPrototypeList } from "@/shared/api/generated/variants/commands";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { DEFINITION_OF_VARIANT } from "@/features/variants/data-access/definition-of-variant";
import { useDeleteMutationOfVariant } from "@/features/variants/data-access/mutations-of-variant";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import {
  BadgesOfVariantOptionSelections,
  BadgesOfVariantOrigins,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/badges-of-variant";
import { SectionOfSimulationsForVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-details/section-of-simulations-for-variant";
import { StateOfMissingVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/state-of-missing-variant";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import { ActionsOfDetailsOfResource } from "@/shared/components/resources/actions-of-details-of-resource";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { SectionOfDetailsOfResource } from "@/shared/components/resources/section-of-details-of-resource";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfPageToViewVariantDetails {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  variant: VariantInPrototypeList;
}

const SectionOfVariantConfiguration = ({
  idOfPrototype,
  variant,
}: {
  idOfPrototype: string;
  variant: VariantInPrototypeList;
}) => {
  const { data: configuration } = useSuspenseQuery(
    queriesOfVariant.prototypeConfiguration(idOfPrototype),
  );

  return (
    <Section title="Configuration">
      <ListOfDescriptionEntries>
        <EntryOfDescriptionList term="Options">
          <BadgesOfVariantOptionSelections options={configuration.options} variant={variant} />
        </EntryOfDescriptionList>
        <EntryOfDescriptionList term="Origins">
          {variant.origins.length > EMPTY ? (
            <BadgesOfVariantOrigins origins={variant.origins} />
          ) : (
            <span className="text-muted-foreground">No matching origin</span>
          )}
        </EntryOfDescriptionList>
        <EntryOfDescriptionList term="Fingerprint">
          <code className="block h-max max-w-full overflow-x-auto text-xs whitespace-nowrap text-muted-foreground">
            {variant.fingerprint}
          </code>
        </EntryOfDescriptionList>
      </ListOfDescriptionEntries>
    </Section>
  );
};

const PageToViewVariantDetails = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  variant,
}: PropsOfPageToViewVariantDetails) => {
  const labelOfVariantForPage = labelOfVariant(variant);
  const deleteMutation = useDeleteMutationOfVariant();
  const navigate = useNavigate();
  const deleteRecord = async () =>
    await deleteMutation.mutateAsync({ idOfPrototype, idOfVariant: variant.id });
  const handleDeleteSuccess = async (): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype },
      search: (previous) => ({ ...previous, tab: "variants" }),
      to: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });
  };

  return (
    <Page
      actions={
        <ActionsOfDetailsOfResource
          deleteRecord={deleteRecord}
          descriptionOfDeletion="Deleting this variant also permanently deletes its simulations and trial history. Any unfinished simulations are cancelled first. This action cannot be undone."
          editLink={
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
          isDeleting={deleteMutation.isPending}
          nameOfRecord={labelOfVariantForPage}
          namesOfEntity={DEFINITION_OF_VARIANT.names}
          onSuccess={handleDeleteSuccess}
        />
      }
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current={labelOfVariantForPage} />}
      title={labelOfVariantForPage}
      width="full"
    >
      <SectionOfDetailsOfResource notes={variant.notes} />

      <SectionOfVariantConfiguration idOfPrototype={idOfPrototype} variant={variant} />

      <SectionOfSimulationsForVariant
        idOfProject={idOfProject}
        idOfPrototype={idOfPrototype}
        idOfVariant={variant.id}
      />
    </Page>
  );
};

const ViewOfVariantDetails = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { project, prototype, variant } = useVariantRouteContext({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });

  if (typeof variant === "undefined") {
    return (
      <Page contentLayout="centered">
        <StateOfMissingVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
      </Page>
    );
  }

  return (
    <PageToViewVariantDetails
      ancestors={createAncestorsOfVariant(project, prototype)}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      variant={variant}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/",
)({
  component: ViewOfVariantDetails,
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.query(queriesOfVariant.prototypeConfiguration(params.idOfPrototype)),
      context.queryClient.query(queriesOfSimulation.list(params.idOfVariant)),
    ]);
  },
});

export { Route };
