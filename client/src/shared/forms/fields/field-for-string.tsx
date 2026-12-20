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
import { Textarea } from "@/shared/components/ui/textarea";
import { useFieldContext } from "@/shared/forms/context-of-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { countGraphemes } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFieldForString {
  autoComplete?: string;
  control: "input" | "number" | "textarea";
  description?: string;
  disabled?: boolean;
  label: string;
  max?: number;
  maxGraphemes?: number;
  min?: number;
  placeholder?: string;
  required?: boolean;
  rows?: number;
  step?: number | "any";
  trimForCounter?: boolean;
}

const FieldForString = ({
  autoComplete = "off",
  control,
  description,
  disabled = false,
  label,
  max,
  maxGraphemes,
  min,
  placeholder,
  required = false,
  rows = 4,
  step,
  trimForCounter = false,
}: PropsOfFieldForString) => {
  const id = useId();
  const field = useFieldContext<string>();
  const errors = useSelector(field.store, (state) => getMessagesOfFieldErrors(state.meta.errors));
  const hasErrors = errors.length > EMPTY;
  const valueForCounter = trimForCounter ? field.state.value.trim() : field.state.value;
  const countOfGraphemes =
    typeof maxGraphemes === "number" ? countGraphemes(valueForCounter) : null;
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
  const commonProps = {
    "aria-invalid": invalid,
    ...(describedBy.length > EMPTY ? { "aria-describedby": describedBy } : {}),
    disabled,
    id,
    name: field.name,
    onBlur: field.handleBlur,
    placeholder,
    required,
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
        {typeof description === "string" ? (
          <FieldDescription id={idOfDescription}>{description}</FieldDescription>
        ) : null}
      </FieldContent>

      {control === "textarea" ? (
        <Textarea
          {...commonProps}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
            field.handleChange(event.currentTarget.value);
          }}
          rows={rows}
        />
      ) : (
        <Input
          {...commonProps}
          autoComplete={autoComplete}
          {...(control === "number" ? { max, min, step } : {})}
          className={control === "number" ? "tabular-nums" : ""}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            field.handleChange(event.currentTarget.value);
          }}
          type={control === "number" ? "number" : "text"}
        />
      )}

      <div>
        {countOfGraphemes === null || typeof maxGraphemes !== "number" ? null : (
          <FieldDescription className={isOverLimit ? "text-destructive" : ""} id={idOfCounter}>
            <span className="tabular-nums">
              {countOfGraphemes}/{maxGraphemes}
            </span>{" "}
            graphemes
          </FieldDescription>
        )}

        {hasErrors ? (
          <FieldError errors={errors.map((message) => ({ message }))} id={idOfError} />
        ) : null}
      </div>
    </Field>
  );
};

export { FieldForString };
export type { PropsOfFieldForString };
