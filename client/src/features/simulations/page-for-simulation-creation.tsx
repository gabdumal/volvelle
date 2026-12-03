import type { ReactNode } from "react";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { labelOfVariant } from "@/features/variants/utilities-of-variant";
import { Page } from "@/shared/components/layout/page";
import { ButtonForFormSubmit } from "@/shared/forms/components/button-for-form-submit";

interface PropsOfPageForSimulationCreation {
  children: ReactNode;
  idOfForm: string;
  isSubmitDisabled: boolean;
  isSubmitting: boolean;
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  variant: DtoOfVariant;
}

const PageForSimulationCreation = ({
  children,
  idOfForm,
  isSubmitDisabled,
  isSubmitting,
  project,
  prototype,
  variant,
}: PropsOfPageForSimulationCreation) => (
  <Page
    actions={
      <ButtonForFormSubmit
        disabled={isSubmitDisabled}
        form={idOfForm}
        isSubmitting={isSubmitting}
        label="Create simulation"
        labelWhileSubmitting="Creating simulation…"
      />
    }
    breadcrumbs={
      <BreadcrumbsOfVariant
        current="Create simulation"
        project={project}
        prototype={prototype}
        variant={variant}
      />
    }
    subtitle={`Create a simulation for ${labelOfVariant(variant)}.`}
    title="Create simulation"
  >
    {children}
  </Page>
);

export { PageForSimulationCreation };
