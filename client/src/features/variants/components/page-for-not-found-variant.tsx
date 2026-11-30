import { Link, useParams } from "@tanstack/react-router";

import { DEFINITION_OF_VARIANT } from "@/features/variants/definition-of-variant";
import { PageForNotFoundEntity } from "@/shared/components/feedback/not-found/page-for-not-found-entity";

const PageForNotFoundVariant = () => {
  const { idOfProject, idOfPrototype } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
  });

  return (
    <PageForNotFoundEntity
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

export { PageForNotFoundVariant };
