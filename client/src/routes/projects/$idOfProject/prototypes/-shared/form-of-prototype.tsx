import type {
  PrototypeInProjectList,
  ResponseOfPrototypeCreation,
} from "@/shared/api/generated/prototypes/commands";

import { ErrorFromPrototypeApi } from "@/features/prototypes/data-access/api-of-prototype";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import {
  DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE,
  SCHEMA_OF_FORM_OF_PROTOTYPE,
  type ValuesOfFormOfPrototype,
} from "@/features/prototypes/forms/schemas/schema-of-form-of-prototype";
import { FieldForLudiiDescriptionFile } from "@/routes/projects/$idOfProject/prototypes/-shared/field-for-ludii-description-file";
import { RULES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/rules";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";

const FIELDS_OF_FORM_OF_PROTOTYPE = ["name", "notes", "nameOfSourceFile", "content"] as const;
const FIELDS_OF_FORM_OF_PROTOTYPE_FOR_EDIT = ["name", "notes", "nameOfSourceFile"] as const;
type FieldOfFormOfPrototype = (typeof FIELDS_OF_FORM_OF_PROTOTYPE)[number];

const FieldsOfFormOfPrototype = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE,
  props: { mode: "create" as "create" | "edit" },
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

type ResponseOfPrototypeForm = PrototypeInProjectList | ResponseOfPrototypeCreation;

interface PropsOfFormOfPrototype<TResponse extends ResponseOfPrototypeForm> {
  defaultValues: ValuesOfFormOfPrototype;
  mode: "create" | "edit";
  onCancel: () => Promise<unknown>;
  onSuccess: (prototype: TResponse) => Promise<unknown>;
  submit: (values: ValuesOfFormOfPrototype) => Promise<TResponse>;
}

const FormOfPrototype = <TResponse extends ResponseOfPrototypeForm>({
  defaultValues,
  mode,
  onCancel,
  onSuccess,
  submit,
}: PropsOfFormOfPrototype<TResponse>) => {
  const form = useFormForEntity<ValuesOfFormOfPrototype, TResponse, FieldOfFormOfPrototype>({
    allowedFields:
      mode === "create" ? FIELDS_OF_FORM_OF_PROTOTYPE : FIELDS_OF_FORM_OF_PROTOTYPE_FOR_EDIT,
    defaultValues,
    getNameOfRecord: (prototype) => prototype.name,
    getServerFieldError: (error) =>
      error instanceof ErrorFromPrototypeApi
        ? { field: error.field ?? null, message: error.message }
        : null,
    mode,
    namesOfEntity: DEFINITION_OF_PROTOTYPE.names,
    onSuccess,
    submit,
    validator: SCHEMA_OF_FORM_OF_PROTOTYPE,
  });

  return (
    <form.AppForm>
      <form.FormForEntity
        mode={mode}
        namesOfEntity={DEFINITION_OF_PROTOTYPE.names}
        onCancel={onCancel}
      >
        <FieldsOfFormOfPrototype form={form} mode={mode} />
      </form.FormForEntity>
    </form.AppForm>
  );
};

export { FormOfPrototype };
