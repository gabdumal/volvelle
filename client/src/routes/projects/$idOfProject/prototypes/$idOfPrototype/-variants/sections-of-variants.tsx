import { useQuery } from "@tanstack/react-query";

import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { SectionOfPrototypeConfiguration } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/section-of-prototype-configuration";

import {
  type PropsOfSectionOfWorkspaceOfVariants,
  SectionOfWorkspaceOfVariants,
} from "./section-of-workspace-of-variants";

type PropsOfSectionsOfVariants = Omit<PropsOfSectionOfWorkspaceOfVariants, "options">;

const SectionsOfVariants = ({
  idOfProject,
  idOfPrototype,
  isActive,
}: PropsOfSectionsOfVariants) => {
  const optionsOfConfiguration = queriesOfVariant.prototypeConfiguration(idOfPrototype);
  const queryOfConfiguration = useQuery({
    ...optionsOfConfiguration,
    enabled: isActive && optionsOfConfiguration.enabled !== false,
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
        idOfProject={idOfProject}
        idOfPrototype={idOfPrototype}
        isActive={isActive}
        options={queryOfConfiguration.data?.options ?? []}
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
