import { Link } from "@tanstack/react-router";

import { DEFINITION_OF_VARIANT } from "@/features/variants/data-access/definition-of-variant";
import { NotFoundEntityState } from "@/shared/components/feedback/states/not-found-entity-state";

interface PropsOfNotFoundVariantState {
  idOfProject: string;
  idOfPrototype: string;
}

const NotFoundVariantState = ({ idOfProject, idOfPrototype }: PropsOfNotFoundVariantState) => (
  <NotFoundEntityState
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

export { NotFoundVariantState };
