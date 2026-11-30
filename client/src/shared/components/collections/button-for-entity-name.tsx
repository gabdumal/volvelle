import type { ReactNode } from "react";

import { Button, type ButtonProps } from "@/shared/components/ui/button";

type PropsOfButtonForEntityName = Omit<
  ButtonProps,
  "children" | "className" | "size" | "variant"
> & {
  children: ReactNode;
};

const ButtonForEntityName = ({ children, ...props }: PropsOfButtonForEntityName) => (
  <Button
    className="h-auto max-w-full justify-start px-0 text-left whitespace-normal"
    variant="link"
    {...props}
  >
    {children}
  </Button>
);

export { ButtonForEntityName };
export type { PropsOfButtonForEntityName };
