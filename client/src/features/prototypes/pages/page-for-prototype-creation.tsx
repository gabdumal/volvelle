import { useNavigate } from "@tanstack/react-router";

import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { useCreateMutationOfPrototype } from "@/features/prototypes/data-access/mutations-of-prototype";
import { FormOfPrototype } from "@/features/prototypes/forms/form-of-prototype";
import {
  DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE,
  type ValuesOfFormOfPrototype,
} from "@/features/prototypes/forms/schemas/schema-of-form-of-prototype";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";

interface PropsOfPageForPrototypeCreation {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
}

const PageForPrototypeCreation = ({ ancestors, idOfProject }: PropsOfPageForPrototypeCreation) => {
  const mutation = useCreateMutationOfPrototype();
  const navigate = useNavigate();

  const submit = async (values: ValuesOfFormOfPrototype) =>
    await mutation.mutateAsync({ ...values, idOfProject, name: values.name.trim() });

  const handleSuccess = async (prototype: DtoOfSummaryOfPrototype): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype: prototype.id },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Create prototype" />}
      title="Create prototype"
    >
      <FormOfPrototype
        defaultValues={DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE}
        mode="create"
        onCancel={async () => {
          await navigate({
            params: { idOfProject },
            to: "/projects/$idOfProject",
          });
        }}
        onSuccess={handleSuccess}
        submit={submit}
      />
    </Page>
  );
};

export { PageForPrototypeCreation };
export type { PropsOfPageForPrototypeCreation };
