import { IconPlus } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import type {
  OptionOfPrototype_Serialize,
  VariantInPrototypeList,
} from "@/shared/api/generated/variants/commands";

import { DEFINITION_OF_VARIANT } from "@/features/variants/data-access/definition-of-variant";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import {
  type VariantsForWorkspace,
  WorkspaceOfVariants,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/workspace-of-variants";
import { EmptyStateForCollection } from "@/shared/components/collections/empty-state-for-collection";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import { EMPTY } from "@/shared/lib/utils";

const EmptyStateForWorkspaceOfVariants = () => (
  <EmptyStateForCollection
    description="Variants describe a configuration of options on a prototype."
    headingLevel="h3"
    nameOfEntity={DEFINITION_OF_VARIANT.names.singular}
  />
);

const hasVariantsForWorkspace = (
  variants: readonly VariantInPrototypeList[],
): variants is VariantsForWorkspace => variants.length > EMPTY;

interface PropsOfSectionOfWorkspaceOfVariants {
  idOfProject: string;
  idOfPrototype: string;
  options: OptionOfPrototype_Serialize[];
}

const SectionOfWorkspaceOfVariants = ({
  idOfProject,
  idOfPrototype,
  options,
}: PropsOfSectionOfWorkspaceOfVariants) => {
  const { data: variants } = useSuspenseQuery(queriesOfVariant.list(idOfPrototype));

  return (
    <Section
      pills={
        <Button
          nativeButton={false}
          render={
            <Link
              params={{ idOfProject, idOfPrototype }}
              search={(previous) => ({ ...previous, tab: "variants" })}
              to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/create"
            />
          }
          size="sm"
        >
          <IconPlus aria-hidden="true" />
          Create variant
        </Button>
      }
      subtitle="Browse generated variants, include the ones you recommend, and create new ones."
      title="Variants"
    >
      {hasVariantsForWorkspace(variants) ? (
        <WorkspaceOfVariants
          idOfProject={idOfProject}
          idOfPrototype={idOfPrototype}
          key={idOfPrototype}
          options={options}
          variants={variants}
        />
      ) : (
        <EmptyStateForWorkspaceOfVariants />
      )}
    </Section>
  );
};

export { SectionOfWorkspaceOfVariants };
