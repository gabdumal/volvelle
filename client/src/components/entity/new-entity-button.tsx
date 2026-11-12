import { IconPlus } from "@tabler/icons-react";
import { Link } from "react-router";

import type { DefinitionsOfDomain } from "@/lib/definitions-of-domain";

import { Button, type ButtonProps } from "@/components/ui/button";

type PropsOfNewEntityButton = ButtonProps &
  Pick<DefinitionsOfDomain, "routeName"> & {
    entityNameInSingular: DefinitionsOfDomain["entity"]["name"]["singular"];
  };

const NewEntityButton = ({
  entityNameInSingular,
  routeName,
  size = "sm",
  ...props
}: PropsOfNewEntityButton) => (
  <Button
    nativeButton={false}
    render={<Link to={`/${routeName}/new`} />}
    size={size}
    {...props}
  >
    <IconPlus />
    New {entityNameInSingular}
  </Button>
);

export type { PropsOfNewEntityButton };
export { NewEntityButton };
