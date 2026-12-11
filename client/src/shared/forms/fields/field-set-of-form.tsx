import type { PropsWithChildren } from "react";

import { FieldDescription, FieldLegend, FieldSet } from "@/shared/components/ui/field";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFieldSetOfForm extends PropsWithChildren {
  className?: string;
  description?: string;
  title: string;
}

const FieldSetOfForm = ({ children, className, description, title }: PropsOfFieldSetOfForm) => (
  <FieldSet className={className}>
    <FieldLegend>{title}</FieldLegend>

    {(description?.length ?? EMPTY) > EMPTY ? (
      <FieldDescription>{description}</FieldDescription>
    ) : null}

    {children}
  </FieldSet>
);

export { FieldSetOfForm };
export type { PropsOfFieldSetOfForm };
