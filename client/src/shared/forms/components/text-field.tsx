import { useSelector } from "@tanstack/react-form";
import { useId } from "react";

import { Field, FieldContent, FieldError, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { getMessagesOfFieldErrors } from "@/shared/forms/field-errors";
import { useFieldContext } from "@/shared/forms/form-context";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfTextField {
  autoComplete?: string;
  label: string;
  placeholder?: string;
}

const TextField = ({ autoComplete = "off", label, placeholder }: PropsOfTextField) => {
  const id = useId();
  const field = useFieldContext<string>();
  const errors = useSelector(field.store, (state) => getMessagesOfFieldErrors(state.meta.errors));
  const invalid = errors.length > EMPTY;

  return (
    <Field data-invalid={invalid}>
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
      </FieldContent>
      <Input
        aria-invalid={invalid}
        autoComplete={autoComplete}
        id={id}
        name={field.name}
        onBlur={field.handleBlur}
        onChange={(event) => {
          field.handleChange(event.currentTarget.value);
        }}
        placeholder={placeholder}
        type="text"
        value={field.state.value}
      />
      {invalid ? <FieldError errors={errors.map((message) => ({ message }))} /> : null}
    </Field>
  );
};

export { TextField };
