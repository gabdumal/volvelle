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
import { getMessagesOfFieldErrors } from "@/shared/forms/field-errors";
import { useFieldContext } from "@/shared/forms/form-context";
import { countGraphemes } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfTextField {
  autoComplete?: string;
  description?: string;
  label: string;
  maxGraphemes?: number;
  placeholder?: string;
  required?: boolean;
}

const TextField = ({
  autoComplete = "off",
  description,
  label,
  maxGraphemes,
  placeholder,
  required = false,
}: PropsOfTextField) => {
  const id = useId();
  const field = useFieldContext<string>();
  const errors = useSelector(field.store, (state) => getMessagesOfFieldErrors(state.meta.errors));
  const hasErrors = errors.length > EMPTY;
  const graphemeCount =
    typeof maxGraphemes === "number" ? countGraphemes(field.state.value.trim()) : null;
  const isOverLimit =
    graphemeCount !== null && typeof maxGraphemes === "number" && graphemeCount > maxGraphemes;
  const invalid = hasErrors || isOverLimit;
  const descriptionId = `${id}-description`;
  const counterId = `${id}-grapheme-count`;
  const errorId = `${id}-error`;
  const describedBy = [
    ...(typeof description === "string" ? [descriptionId] : []),
    ...(graphemeCount === null ? [] : [counterId]),
    ...(hasErrors ? [errorId] : []),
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
        <FieldDescription id={descriptionId}>{description}</FieldDescription>
      ) : null}
      {graphemeCount === null || typeof maxGraphemes !== "number" ? null : (
        <FieldDescription
          className={graphemeCount > maxGraphemes ? "text-destructive" : ""}
          id={counterId}
        >
          {graphemeCount}/{maxGraphemes} graphemes
        </FieldDescription>
      )}
      {hasErrors ? (
        <FieldError errors={errors.map((message) => ({ message }))} id={errorId} />
      ) : null}
    </Field>
  );
};

export { TextField };
