import { Link } from "@tanstack/react-router";

import { Route as RouteOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { ButtonForEntityName } from "@/shared/components/collections/button-for-entity-name";

interface PropsOfLinkToVariant {
  idOfVariant: string;
  name: string;
}

const LinkToVariant = ({ idOfVariant, name }: PropsOfLinkToVariant) => {
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();

  return (
    <ButtonForEntityName
      aria-label={`Open variant: ${name}`}
      nativeButton={false}
      render={
        <Link
          params={{ idOfProject, idOfPrototype, idOfVariant }}
          search={(previous) => ({ ...previous, tab: "variants" })}
          to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant"
        />
      }
    >
      {name}
    </ButtonForEntityName>
  );
};

export { LinkToVariant };
