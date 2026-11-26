import { useSelector } from "@tanstack/react-form";
import { type ChangeEvent, useId } from "react";

import { Field, FieldContent, FieldError, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";
import { getMessagesOfFieldErrors } from "@/shared/forms/field-errors";
import { useFieldContext } from "@/shared/forms/form-context";
import { countGraphemes } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfTextField {
  autoComplete?: string;
  label: string;
  maxGraphemes?: number;
  placeholder?: string;
  required?: boolean;
}

const TextField = ({
  autoComplete = "off",
  label,
  maxGraphemes,
  placeholder,
  required = false,
}: PropsOfTextField) => {
  const id = useId();
  const field = useFieldContext<string>();
  const errors = useSelector(field.store, (state) => getMessagesOfFieldErrors(state.meta.errors));
  const invalid = errors.length > EMPTY;
  const counter = (() => {
    if (typeof maxGraphemes === "number") {
      return {
        current: countGraphemes(field.state.value.trim()),
        maximum: maxGraphemes,
        unit: "graphemes",
      };
    }
    return null;
  })();
  const counterId = `${id}-counter`;
  const errorId = `${id}-error`;

  const inputProps = {
    "aria-invalid": invalid,
    autoComplete,
    id,
    name: field.name,
    onBlur: field.handleBlur,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      field.handleChange(event.currentTarget.value);
    },
    placeholder,
    required,
    type: "text" as const,
    value: field.state.value,
  };

  return (
    <Field data-invalid={invalid}>
      <FieldContent>
        <FieldLabel htmlFor={id}>
          {label}
          {required ? (
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          ) : null}
        </FieldLabel>
      </FieldContent>
      {counter === null ? (
        <Input {...inputProps} {...(invalid ? { "aria-describedby": errorId } : {})} />
      ) : (
        <InputGroup>
          <InputGroupInput
            {...inputProps}
            aria-describedby={invalid ? `${counterId} ${errorId}` : counterId}
          />
          <InputGroupAddon align="block-end" className="justify-end">
            <InputGroupText
              aria-label={`${counter.current} of ${counter.maximum} ${counter.unit} used`}
              className="text-xs tabular-nums"
              id={counterId}
            >
              {counter.current}/{counter.maximum} {counter.unit}
            </InputGroupText>
          </InputGroupAddon>
        </InputGroup>
      )}
      {invalid ? <FieldError errors={errors.map((message) => ({ message }))} id={errorId} /> : null}
    </Field>
  );
};

export { TextField };
