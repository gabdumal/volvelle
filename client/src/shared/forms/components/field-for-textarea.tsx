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
import { useFieldContext } from "@/shared/forms/context-of-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { countGraphemes } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFieldForTextarea {
  label: string;
  maxGraphemes?: number;
  placeholder?: string;
  required?: boolean;
  rows?: number;
}

const FieldForTextarea = ({
  label,
  maxGraphemes,
  placeholder,
  required = false,
  rows = 4,
}: PropsOfFieldForTextarea) => {
  const id = useId();
  const field = useFieldContext<string>();
  const errors = useSelector(field.store, (state) => getMessagesOfFieldErrors(state.meta.errors));
  const hasErrors = errors.length > EMPTY;
  const countOfGraphemes =
    typeof maxGraphemes === "number" ? countGraphemes(field.state.value) : null;
  const isOverLimit =
    countOfGraphemes !== null &&
    typeof maxGraphemes === "number" &&
    countOfGraphemes > maxGraphemes;
  const invalid = hasErrors || isOverLimit;
  const idOfCounter = `${id}-grapheme-count`;
  const idOfError = `${id}-error`;
  const describedBy = [
    ...(countOfGraphemes === null ? [] : [idOfCounter]),
    ...(hasErrors ? [idOfError] : []),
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

export { FieldForTextarea };
