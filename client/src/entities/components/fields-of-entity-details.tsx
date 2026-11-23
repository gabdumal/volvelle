import { RULES_OF_PROJECT } from "@shared/api/generated";
import { withFieldGroup } from "@shared/forms/create-app-form";

const DEFAULT_VALUES_OF_ENTITY_DETAILS = {
  description: "",
  name: "",
};

const FIELD_MAP_OF_ENTITY_DETAILS = {
  description: "description",
  name: "name",
} as const;

const FIELDS_OF_ENTITY_DETAILS = Object.values(FIELD_MAP_OF_ENTITY_DETAILS);

const DESCRIPTION_PLACEHOLDER =
  "Tabletop game for 2 players, on a square board of 8x8 slots. " +
  "Each player has a specific set of pieces.";

const FieldsOfEntityDetails = withFieldGroup({
  defaultValues: DEFAULT_VALUES_OF_ENTITY_DETAILS,
  props: {
    maxGraphemes: RULES_OF_PROJECT.description.maxGraphemes,
  },
  render: ({ group, maxGraphemes }) => (
    <>
      <group.AppField name="name">
        {(field) => <field.TextField label="Name" placeholder="Chess" />}
      </group.AppField>
      <group.AppField name="description">
        {(field) => (
          <field.TextareaField
            label="Description"
            maxGraphemes={maxGraphemes}
            placeholder={DESCRIPTION_PLACEHOLDER}
          />
        )}
      </group.AppField>
    </>
  ),
});

export { FieldsOfEntityDetails, FIELD_MAP_OF_ENTITY_DETAILS, FIELDS_OF_ENTITY_DETAILS };
