import { FieldForLudiiDescriptionFile } from "@/features/prototypes/forms/fields/field-for-ludii-description-file";
import { DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE } from "@/features/prototypes/forms/schemas/schema-of-form-of-prototype";
import { RULES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/rules";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";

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
