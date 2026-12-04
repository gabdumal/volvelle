import { Link } from "@tanstack/react-router";

import { ButtonForEntityName } from "@/shared/components/collections/button-for-entity-name";

interface PropsOfLinkToVariant {
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
  name: string;
}

const LinkToVariant = ({ idOfProject, idOfPrototype, idOfVariant, name }: PropsOfLinkToVariant) => (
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

export { LinkToVariant };
