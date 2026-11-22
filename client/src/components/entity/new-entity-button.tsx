import { IconPlus } from "@tabler/icons-react";
import { Link } from "react-router";

import { Button, type ButtonProps } from "@/components/ui/button";

interface PropsOfNewEntityButton extends ButtonProps {
  nameOfEntityInSingular: string;
  to: string;
}

const NewEntityButton = ({
  nameOfEntityInSingular,
  size = "sm",
  to,
  ...props
}: PropsOfNewEntityButton) => (
  <Button nativeButton={false} render={<Link to={to} />} size={size} {...props}>
    <IconPlus />
    New {nameOfEntityInSingular}
  </Button>
);

export type { PropsOfNewEntityButton };
export { NewEntityButton };
