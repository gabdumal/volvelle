import { Link } from "@tanstack/react-router";

import { DEFINITION_OF_VARIANT } from "@/features/variants/data-access/definition-of-variant";
import { StateOfMissingEntity } from "@/shared/components/feedback/states/state-of-missing-entity";

interface PropsOfStateOfMissingVariant {
  idOfProject: string;
  idOfPrototype: string;
}

const StateOfMissingVariant = ({ idOfProject, idOfPrototype }: PropsOfStateOfMissingVariant) => (
  <StateOfMissingEntity
    namesOfEntity={DEFINITION_OF_VARIANT.names}
    returnToParent={{
      nameOfParent: "prototype",
      renderLinkToParent: (
        <Link
          params={{ idOfProject, idOfPrototype }}
          search={(previous) => ({ ...previous, tab: "variants" })}
          to="/projects/$idOfProject/prototypes/$idOfPrototype"
        />
      ),
    }}
  />
);

export { StateOfMissingVariant };
