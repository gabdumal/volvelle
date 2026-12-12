import { useQuery } from "@tanstack/react-query";

import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { SectionOfPrototypeConfiguration } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/section-of-prototype-configuration";

import { SectionOfWorkspaceOfVariants } from "./section-of-workspace-of-variants";

interface PropsOfSectionsOfVariants {
  idOfProject: string;
  idOfPrototype: string;
  isActive: boolean;
}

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
