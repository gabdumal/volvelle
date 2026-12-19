import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  useNavigate,
} from "@tanstack/react-router";

import type {
  PrototypeInProjectList,
  ResponseOfPrototypeDetails,
} from "@/shared/api/generated/prototypes/commands";

import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { useUpdateMutationOfPrototype } from "@/features/prototypes/data-access/mutations-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { getValuesOfFormOfPrototype } from "@/features/prototypes/forms/schemas/schema-of-form-of-prototype";
import { Route as RouteOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { FormOfPrototype } from "@/routes/projects/$idOfProject/prototypes/-shared/form-of-prototype";
import { createAncestorsOfPrototype } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { PageForEntityLoadError } from "@/shared/router/page-for-entity-load-error";

interface PropsOfPageToEditPrototype {
  ancestors: readonly AncestorOfResource[];
  prototype: ResponseOfPrototypeDetails;
}

const PageToEditPrototype = ({ ancestors, prototype }: PropsOfPageToEditPrototype) => {
  const mutation = useUpdateMutationOfPrototype();
  const navigate = useNavigate({ from: "/projects/$idOfProject/prototypes/$idOfPrototype/edit" });

  const submit = async (values: ReturnType<typeof getValuesOfFormOfPrototype>) =>
    await mutation.mutateAsync({
      idOfProject: prototype.idOfProject,
      idOfPrototype: prototype.id,
      name: values.name.trim(),
      nameOfSourceFile: values.nameOfSourceFile,
      notes: values.notes,
    });

  const handleSuccess = async (updatedPrototype: PrototypeInProjectList): Promise<void> => {
    await navigate({
      params: {
        idOfProject: updatedPrototype.idOfProject,
        idOfPrototype: updatedPrototype.id,
      },
      search: (previous) => previous,
      to: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Edit prototype" />}
      title="Edit prototype"
      width="limited"
    >
      <FormOfPrototype
        defaultValues={getValuesOfFormOfPrototype(prototype)}
        key={prototype.id}
        mode="edit"
        onCancel={async () => {
          await navigate({
            params: { idOfProject: prototype.idOfProject, idOfPrototype: prototype.id },
            search: (previous) => previous,
            to: "/projects/$idOfProject/prototypes/$idOfPrototype",
          });
        }}
        onSuccess={handleSuccess}
        submit={submit}
      />
    </Page>
  );
};

const ViewToEditPrototype = () => {
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const { data: prototype } = useSuspenseQuery(
    queriesOfPrototype.detail(idOfProject, idOfPrototype),
  );

  return (
    <PageToEditPrototype
      ancestors={createAncestorsOfPrototype(project, prototype)}
      prototype={prototype}
    />
  );
};

const ErrorStateForRouteToEditPrototype = ({ error }: ErrorComponentProps) => {
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();

  return (
    <PageForEntityLoadError
      definitionOfEntity={DEFINITION_OF_PROTOTYPE}
      error={error}
      nameOfEntity={DEFINITION_OF_PROTOTYPE.names.singular}
      returnToParent={{
        nameOfParent: "prototype",
        renderLinkToParent: (
          <Link
            params={{ idOfProject, idOfPrototype }}
            search={(previous) => ({ ...previous, tab: previous.tab ?? "overview" })}
            to="/projects/$idOfProject/prototypes/$idOfPrototype"
          />
        ),
      }}
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/edit")({
  component: ViewToEditPrototype,
  errorComponent: ErrorStateForRouteToEditPrototype,
});

export { Route };
