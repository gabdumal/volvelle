import { Link } from "@tanstack/react-router";

import { Route as PrototypeRoute } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { EntityNameButton } from "@/shared/components/collections/entity-name-button";

interface PropsOfVariantNameLink {
  idOfVariant: string;
  name: string;
}

const VariantNameLink = ({ idOfVariant, name }: PropsOfVariantNameLink) => {
  const { idOfProject, idOfPrototype } = PrototypeRoute.useParams();

  return (
    <EntityNameButton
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
    </EntityNameButton>
  );
};

export { VariantNameLink };
