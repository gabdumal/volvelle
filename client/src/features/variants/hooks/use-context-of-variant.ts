import { useSuspenseQuery } from "@tanstack/react-query";

import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { queriesOfPrototype } from "@/features/prototypes/api/queries-of-prototype";
import { queriesOfVariant } from "@/features/variants/api/queries-of-variant";

interface PropsOfUseContextOfVariant {
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
}

const useContextOfVariant = ({
  idOfProject,
  idOfPrototype,
  idOfVariant,
}: PropsOfUseContextOfVariant) => {
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const { data: prototype } = useSuspenseQuery(
    queriesOfPrototype.detail(idOfProject, idOfPrototype),
  );
  const { data: catalogue } = useSuspenseQuery(queriesOfVariant.catalogue(idOfPrototype));
  const variant = catalogue.variants.find((candidate) => candidate.id === idOfVariant);

  return { project, prototype, variant };
};

export { useContextOfVariant };
