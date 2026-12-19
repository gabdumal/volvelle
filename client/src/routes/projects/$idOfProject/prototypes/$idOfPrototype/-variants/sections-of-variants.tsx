import { useSuspenseQuery } from "@tanstack/react-query";

import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { SectionOfPrototypeConfiguration } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/section-of-prototype-configuration";
import { SectionOfWorkspaceOfVariants } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/section-of-workspace-of-variants";

interface PropsOfSectionsOfVariants {
  idOfProject: string;
  idOfPrototype: string;
  isActive: boolean;
}

const SectionsOfActiveVariants = ({
  idOfProject,
  idOfPrototype,
}: Omit<PropsOfSectionsOfVariants, "isActive">) => {
  const { data: configuration } = useSuspenseQuery(
    queriesOfVariant.prototypeConfiguration(idOfPrototype),
  );

  return (
    <>
      <SectionOfWorkspaceOfVariants
        idOfProject={idOfProject}
        idOfPrototype={idOfPrototype}
        options={configuration.options}
      />
      <SectionOfPrototypeConfiguration configuration={configuration} />
    </>
  );
};

const SectionsOfVariants = ({ isActive, ...props }: PropsOfSectionsOfVariants) =>
  isActive ? <SectionsOfActiveVariants {...props} /> : null;

export { SectionsOfVariants };
