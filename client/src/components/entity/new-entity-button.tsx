import { IconPlus } from "@tabler/icons-react";
import { Link } from "react-router";

import { Button, type ButtonProps } from "@/components/ui/button";

interface PropsOfNewEntityButton extends ButtonProps {
  entityNameInSingular: string;
  to: string;
}

const NewEntityButton = ({
  entityNameInSingular,
  size = "sm",
  to,
  ...props
}: PropsOfNewEntityButton) => (
  <Button nativeButton={false} render={<Link to={to} />} size={size} {...props}>
    <IconPlus />
    New {entityNameInSingular}
  </Button>
);

export type { PropsOfNewEntityButton };
export { NewEntityButton };
