import type { ReactNode } from "react";

import { Button, type ButtonProps } from "@/shared/components/ui/button";

type PropsOfEntityNameButton = Omit<ButtonProps, "children" | "className" | "size" | "variant"> & {
  children: ReactNode;
};

const EntityNameButton = ({ children, ...props }: PropsOfEntityNameButton) => (
  <Button
    className="h-auto max-w-full justify-start px-0 text-left whitespace-normal"
    variant="link"
    {...props}
  >
    {children}
  </Button>
);

export { EntityNameButton };
export type { PropsOfEntityNameButton };
