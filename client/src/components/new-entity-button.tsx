import { IconPlus } from "@tabler/icons-react";
import { Link } from "react-router";

import { Button, type ButtonProps } from "@/components/ui/button";

interface PropsOfNewEntityButton extends ButtonProps {
  entityNameInSingular: string;
  routeName: string;
}

const NewEntityButton = ({
  entityNameInSingular,
  routeName,
  ...props
}: PropsOfNewEntityButton) => (
  <Button
    nativeButton={false}
    render={<Link to={`/${routeName}/new`} />}
    {...props}
  >
    <IconPlus />
    New {entityNameInSingular}
  </Button>
);

export type { PropsOfNewEntityButton };
export { NewEntityButton };
