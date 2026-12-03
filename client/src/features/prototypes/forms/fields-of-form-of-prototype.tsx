import { IconFileText, IconX } from "@tabler/icons-react";
import { type ChangeEvent, useEffect, useId, useRef, useState } from "react";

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
import { FieldSetOfForm } from "@/shared/forms/components/field-set-of-form";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { EMPTY } from "@/shared/lib/utils";

const INITIAL_ID_OF_READ_REQUEST = 0;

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
  const idOfDescription = `${id}-description`;
  const idOfError = `${id}-error`;
  const idOfStatus = `${id}-status`;
  const idOfReadRequest = useRef(INITIAL_ID_OF_READ_REQUEST);
  const [nameOfFile, setNameOfFile] = useState<string | null>(null);
  const [fileReadError, setFileReadError] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);

  useEffect(
    () => () => {
      idOfReadRequest.current += 1;
    },
    [],
  );

  const errors = [...contentErrors, ...errorsOfNameOfSourceFile];
  const invalid = errors.length > EMPTY || fileReadError !== null;
  const describedBy = [
    idOfDescription,
    ...(isReading ? [idOfStatus] : []),
    ...(invalid ? [idOfError] : []),
  ].join(" ");

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";

    if (typeof file === "undefined") {
      return;
    }

    idOfReadRequest.current += 1;
    const idOfCurrentRead = idOfReadRequest.current;
    onContentChange("");
    onChangeOfNameOfSourceFile("");
    setNameOfFile(null);
    setFileReadError(null);
    setIsReading(true);

    file
      .text()
      .then((content) => {
        if (idOfCurrentRead !== idOfReadRequest.current) {
          return;
        }

        onContentChange(content);
        onChangeOfNameOfSourceFile(file.name);
        setNameOfFile(file.name);
      })
      .catch(() => {
        if (idOfCurrentRead !== idOfReadRequest.current) {
          return;
        }

        setFileReadError("The selected file could not be read. Please choose it again.");
      })
      .finally(() => {
        if (idOfCurrentRead === idOfReadRequest.current) {
          setIsReading(false);
        }
      });
  };

  const handleClearFile = (): void => {
    idOfReadRequest.current += 1;
    onContentChange("");
    onChangeOfNameOfSourceFile("");
    setNameOfFile(null);
    setFileReadError(null);
    setIsReading(false);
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
        <FieldDescription id={idOfDescription}>
          Select a .lud file containing the game&apos;s rules.
        </FieldDescription>
      </FieldContent>
      {nameOfFile === null ? (
        <Input
          accept=".lud"
          aria-busy={isReading}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          disabled={isReading}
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
            <ItemTitle className="max-w-full">{nameOfFile}</ItemTitle>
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
      {isReading ? (
        <FieldDescription aria-live="polite" id={idOfStatus} role="status">
          Reading {nameOfFile ?? "selected file"}…
        </FieldDescription>
      ) : null}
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
        <FieldSetOfForm title="Definitions">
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
        </FieldSetOfForm>
        <FieldSetOfForm title="Ludii source">
          {mode === "edit" ? (
            <form.AppField name="nameOfSourceFile">
              {(field) => (
                <field.FieldForText
                  description="Update the source filename. The original description content is preserved."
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
          ) : null}
        </FieldSetOfForm>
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
