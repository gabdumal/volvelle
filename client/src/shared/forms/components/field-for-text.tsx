import { useSelector } from "@tanstack/react-form";
import { type ChangeEvent, useId } from "react";

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { useFieldContext } from "@/shared/forms/context-of-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { countGraphemes } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFieldForText {
  autoComplete?: string;
  description?: string;
  label: string;
  maxGraphemes?: number;
  placeholder?: string;
  required?: boolean;
}

const FieldForText = ({
  autoComplete = "off",
  description,
  label,
  maxGraphemes,
  placeholder,
  required = false,
}: PropsOfFieldForText) => {
  const id = useId();
  const field = useFieldContext<string>();
  const errors = useSelector(field.store, (state) => getMessagesOfFieldErrors(state.meta.errors));
  const hasErrors = errors.length > EMPTY;
  const countOfGraphemes =
    typeof maxGraphemes === "number" ? countGraphemes(field.state.value.trim()) : null;
  const isOverLimit =
    countOfGraphemes !== null &&
    typeof maxGraphemes === "number" &&
    countOfGraphemes > maxGraphemes;
  const invalid = hasErrors || isOverLimit;
  const idOfDescription = `${id}-description`;
  const idOfCounter = `${id}-grapheme-count`;
  const idOfError = `${id}-error`;
  const describedBy = [
    ...(typeof description === "string" ? [idOfDescription] : []),
    ...(countOfGraphemes === null ? [] : [idOfCounter]),
    ...(hasErrors ? [idOfError] : []),
  ].join(" ");

  const inputProps = {
    "aria-invalid": invalid,
    ...(describedBy.length > EMPTY ? { "aria-describedby": describedBy } : {}),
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
      <Input {...inputProps} />
      {typeof description === "string" ? (
        <FieldDescription id={idOfDescription}>{description}</FieldDescription>
      ) : null}
      {countOfGraphemes === null || typeof maxGraphemes !== "number" ? null : (
        <FieldDescription
          className={countOfGraphemes > maxGraphemes ? "text-destructive" : ""}
          id={idOfCounter}
        >
          {countOfGraphemes}/{maxGraphemes} graphemes
        </FieldDescription>
      )}
      {hasErrors ? (
        <FieldError errors={errors.map((message) => ({ message }))} id={idOfError} />
      ) : null}
    </Field>
  );
};

export { FieldForText };
