import { IconFileText, IconX } from "@tabler/icons-react";
import { type ChangeEvent, useId, useState } from "react";

import { DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE } from "@/features/prototypes/forms/schema-of-form-of-prototype";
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
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFieldForLudiiDescriptionFile {
  contentErrors: string[];
  errorsOfNameOfSourceFile: string[];
  onBlurOfNameOfSourceFile: () => void;
  onChangeOfNameOfSourceFile: (nameOfFile: string) => void;
  onContentBlur: () => void;
  onContentChange: (content: string) => void;
}

const FieldForLudiiDescriptionFile = ({
  contentErrors,
  errorsOfNameOfSourceFile,
  onBlurOfNameOfSourceFile,
  onChangeOfNameOfSourceFile,
  onContentBlur,
  onContentChange,
}: PropsOfFieldForLudiiDescriptionFile) => {
  const id = useId();
  const idOfError = `${id}-error`;
  const [nameOfFile, setNameOfFile] = useState<string | null>(null);
  const [fileReadError, setFileReadError] = useState<string | null>(null);
  const errors = [...contentErrors, ...errorsOfNameOfSourceFile];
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
        onContentChange(content);
        onChangeOfNameOfSourceFile(file.name);
        setNameOfFile(file.name);
        setFileReadError(null);
      })
      .catch(() => {
        onContentChange("");
        onChangeOfNameOfSourceFile("");
        setNameOfFile(null);
        setFileReadError("The selected file could not be read. Please choose it again.");
      });
  };

  const handleClearFile = (): void => {
    onContentChange("");
    onChangeOfNameOfSourceFile("");
    setNameOfFile(null);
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
      {nameOfFile === null ? (
        <Input
          accept=".lud"
          {...(invalid ? { "aria-describedby": idOfError } : {})}
          aria-invalid={invalid}
          id={id}
          name="content"
          onBlur={() => {
            onContentBlur();
            onBlurOfNameOfSourceFile();
          }}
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
            <ItemTitle className="max-w-full break-all">{nameOfFile}</ItemTitle>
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
        id={idOfError}
      />
    </Field>
  );
};

const FIELDS_OF_FORM_OF_PROTOTYPE = ["name", "notes", "nameOfSourceFile", "content"] as const;
const FIELDS_OF_FORM_OF_PROTOTYPE_FOR_EDIT = ["name", "notes", "nameOfSourceFile"] as const;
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
            <field.FieldForText
              label="Name"
              maxGraphemes={RULES_OF_PROTOTYPE.name.maxGraphemes}
              placeholder="Initial rules"
              required
            />
          )}
        </form.AppField>
        <form.AppField name="notes">
          {(field) => (
            <field.FieldForTextarea
              label="Notes"
              maxGraphemes={RULES_OF_PROTOTYPE.notes.maxGraphemes}
              placeholder="What makes this prototype different?"
            />
          )}
        </form.AppField>
        {mode === "edit" ? (
          <form.AppField name="nameOfSourceFile">
            {(field) => (
              <field.FieldForText
                label="Ludii source filename"
                maxGraphemes={RULES_OF_PROTOTYPE.nameOfSourceFile.maxGraphemes}
                placeholder="Chess.lud"
                required
              />
            )}
          </form.AppField>
        ) : null}
        {mode === "create" ? (
          <form.AppField name="content">
            {(contentField) => (
              <form.AppField name="nameOfSourceFile">
                {(fieldOfNameOfSourceFile) => (
                  <FieldForLudiiDescriptionFile
                    contentErrors={getMessagesOfFieldErrors(contentField.state.meta.errors)}
                    errorsOfNameOfSourceFile={getMessagesOfFieldErrors(
                      fieldOfNameOfSourceFile.state.meta.errors,
                    )}
                    onBlurOfNameOfSourceFile={fieldOfNameOfSourceFile.handleBlur}
                    onChangeOfNameOfSourceFile={fieldOfNameOfSourceFile.handleChange}
                    onContentBlur={contentField.handleBlur}
                    onContentChange={contentField.handleChange}
                  />
                )}
              </form.AppField>
            )}
          </form.AppField>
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
