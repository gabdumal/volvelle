import { Link, useParams } from "@tanstack/react-router";

import { DEFINITION_OF_VARIANT } from "@/features/variants/variant.definition";
import { PageForEntityIsNotFound } from "@/shared/components/feedback/not-found/page-for-entity-is-not-found";

const PageForVariantIsNotFound = () => {
  const { idOfProject, idOfPrototype } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
  });

  return (
    <PageForEntityIsNotFound
      linkToList={
        <Link
          params={{ idOfProject, idOfPrototype }}
          search={(previous) => ({ ...previous, tab: "variants" })}
          to="/projects/$idOfProject/prototypes/$idOfPrototype"
        />
      }
      namesOfEntity={DEFINITION_OF_VARIANT.names}
      returnToLabel="prototype"
    />
  );
};

export { PageForVariantIsNotFound };
