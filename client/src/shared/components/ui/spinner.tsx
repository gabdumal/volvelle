import { IconLoader } from "@tabler/icons-react";
import { cn } from "cn";

const Spinner = ({ className, ...props }: React.ComponentProps<"svg">) => (
  <IconLoader
    aria-label="Loading"
    className={cn("size-4 animate-spin", className)}
    data-slot="spinner"
    role="status"
    {...props}
  />
);

export { Spinner };
