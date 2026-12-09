import { useQuery } from "@tanstack/react-query";

import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { SectionOfPrototypeConfiguration } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/section-of-prototype-configuration";

import {
  type PropsOfSectionOfWorkspaceOfVariants,
  SectionOfWorkspaceOfVariants,
} from "./section-of-workspace-of-variants";

type PropsOfSectionsOfVariants = Omit<PropsOfSectionOfWorkspaceOfVariants, "categoriesOfOptions">;

const SectionsOfVariants = ({
  idOfProject,
  idOfPrototype,
  isActive,
}: PropsOfSectionsOfVariants) => {
  const queryOfConfiguration = useQuery({
    ...queriesOfVariant.prototypeConfiguration(idOfPrototype),
    enabled: isActive,
    retry: false,
  });

  const retryConfiguration = async (): Promise<void> => {
    await queryOfConfiguration.refetch({ throwOnError: true });
  };

  if (!isActive) {
    return null;
  }

  return (
    <>
      <SectionOfWorkspaceOfVariants
        categoriesOfOptions={queryOfConfiguration.data?.categoriesOfOptions ?? []}
        idOfProject={idOfProject}
        idOfPrototype={idOfPrototype}
        isActive={isActive}
      />

      <SectionOfPrototypeConfiguration
        configuration={queryOfConfiguration.data}
        error={queryOfConfiguration.error}
        isLoading={queryOfConfiguration.isLoading}
        onRetry={retryConfiguration}
      />
    </>
  );
};

export { SectionsOfVariants };
