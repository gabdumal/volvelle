import { IconFileText, IconX } from "@tabler/icons-react";
import { useSelector } from "@tanstack/react-form";
import { type ChangeEvent, useId, useState } from "react";

import { DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE } from "@/features/prototypes/forms/form-of-prototype.schema";
import { RULES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/rules";
import { Button } from "@/shared/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { Item, ItemContent, ItemMedia, ItemTitle } from "@/shared/components/ui/item";
import { withForm } from "@/shared/forms/create-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/field-errors";
import { useFieldContext } from "@/shared/forms/form-context";
import { EMPTY } from "@/shared/lib/utils";

const LudiiDescriptionFileField = () => {
  const id = useId();
  const errorId = `${id}-error`;
  const field = useFieldContext<string>();
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileReadError, setFileReadError] = useState<string | null>(null);
  const errors = useSelector(field.store, (state) => getMessagesOfFieldErrors(state.meta.errors));
  const invalid = errors.length > EMPTY || fileReadError !== null;

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";

    if (typeof file === "undefined") {
      return;
    }

    file
      .text()
      .then((content) => {
        field.handleChange(content);
        setFileName(file.name);
        setFileReadError(null);
      })
      .catch(() => {
        field.handleChange("");
        setFileName(null);
        setFileReadError("The selected file could not be read. Please choose it again.");
      });
  };

  const handleClearFile = (): void => {
    field.handleChange("");
    setFileName(null);
    setFileReadError(null);
  };

  return (
    <Field data-invalid={invalid}>
      <FieldContent>
        <FieldLabel htmlFor={id}>
          Ludii description file{" "}
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        </FieldLabel>
        <FieldDescription>Select a .lud file containing the game&apos;s rules.</FieldDescription>
      </FieldContent>
      {fileName === null ? (
        <Input
          accept=".lud,text/plain"
          {...(invalid ? { "aria-describedby": errorId } : {})}
          aria-invalid={invalid}
          id={id}
          name={field.name}
          onBlur={field.handleBlur}
          onChange={handleFileChange}
          required
          type="file"
        />
      ) : (
        <Item size="sm" variant="outline">
          <ItemMedia variant="icon">
            <IconFileText aria-hidden="true" />
          </ItemMedia>
          <ItemContent>
            <ItemTitle className="max-w-full break-all">{fileName}</ItemTitle>
          </ItemContent>
          <Button
            aria-label="Remove selected Ludii description file"
            onClick={handleClearFile}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            <IconX aria-hidden="true" />
          </Button>
        </Item>
      )}
      <FieldError
        errors={[
          ...errors.map((message) => ({ message })),
          ...(fileReadError === null ? [] : [{ message: fileReadError }]),
        ]}
        id={errorId}
      />
    </Field>
  );
};

const FIELDS_OF_FORM_OF_PROTOTYPE = ["name", "notes", "content"] as const;
const FIELDS_OF_FORM_OF_PROTOTYPE_FOR_EDIT = ["name", "notes"] as const;
type FieldOfFormOfPrototype = (typeof FIELDS_OF_FORM_OF_PROTOTYPE)[number];

interface PropsOfFieldsOfFormOfPrototype {
  mode: "create" | "edit";
}

const DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_PROTOTYPE: PropsOfFieldsOfFormOfPrototype = {
  mode: "create",
};

const FieldsOfFormOfPrototype = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE,
  props: DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_PROTOTYPE,
  render: function render({ form, mode }) {
    return (
      <>
        <form.AppField name="name">
          {(field) => (
            <field.TextField
              label="Name"
              maxGraphemes={RULES_OF_PROTOTYPE.name.maxGraphemes}
              placeholder="Initial rules"
              required
            />
          )}
        </form.AppField>
        <form.AppField name="notes">
          {(field) => (
            <field.TextareaField
              label="Notes"
              maxGraphemes={RULES_OF_PROTOTYPE.notes.maxGraphemes}
              placeholder="What makes this prototype different?"
            />
          )}
        </form.AppField>
        {mode === "create" ? (
          <form.AppField name="content">{() => <LudiiDescriptionFileField />}</form.AppField>
        ) : (
          <Field>
            <FieldContent>
              <FieldLabel>Source description</FieldLabel>
              <FieldDescription>
                The original Ludii description is preserved. Its content cannot be changed when
                editing prototype details.
              </FieldDescription>
            </FieldContent>
          </Field>
        )}
      </>
    );
  },
});

export {
  FIELDS_OF_FORM_OF_PROTOTYPE,
  FIELDS_OF_FORM_OF_PROTOTYPE_FOR_EDIT,
  FieldsOfFormOfPrototype,
};
export type { FieldOfFormOfPrototype };
