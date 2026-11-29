import { useSelector } from "@tanstack/react-form";
import { useId } from "react";

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/shared/components/ui/field";
import { Textarea } from "@/shared/components/ui/textarea";
import { getMessagesOfFieldErrors } from "@/shared/forms/field-errors";
import { useFieldContext } from "@/shared/forms/form-context";
import { countGraphemes } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfTextareaField {
  label: string;
  maxGraphemes?: number;
  placeholder?: string;
  required?: boolean;
  rows?: number;
}

const TextareaField = ({
  label,
  maxGraphemes,
  placeholder,
  required = false,
  rows = 4,
}: PropsOfTextareaField) => {
  const id = useId();
  const field = useFieldContext<string>();
  const errors = useSelector(field.store, (state) => getMessagesOfFieldErrors(state.meta.errors));
  const hasErrors = errors.length > EMPTY;
  const graphemeCount = typeof maxGraphemes === "number" ? countGraphemes(field.state.value) : null;
  const isOverLimit =
    graphemeCount !== null && typeof maxGraphemes === "number" && graphemeCount > maxGraphemes;
  const invalid = hasErrors || isOverLimit;
  const counterId = `${id}-grapheme-count`;
  const errorId = `${id}-error`;
  const describedBy = [
    ...(graphemeCount === null ? [] : [counterId]),
    ...(hasErrors ? [errorId] : []),
  ].join(" ");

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
      <Textarea
        aria-invalid={invalid}
        {...(describedBy.length > EMPTY ? { "aria-describedby": describedBy } : {})}
        id={id}
        name={field.name}
        onBlur={field.handleBlur}
        onChange={(event) => {
          field.handleChange(event.currentTarget.value);
        }}
        placeholder={placeholder}
        required={required}
        rows={rows}
        value={field.state.value}
      />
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

export { TextareaField };
