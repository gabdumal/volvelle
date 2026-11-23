import { withFieldGroup } from "@/shared/forms/create-app-form";

interface ValuesOfEntityDetails {
  description: string;
  name: string;
}

interface PropsOfFieldsOfEntityDetails {
  maxGraphemes: number;
}

const DEFAULT_VALUES_OF_ENTITY_DETAILS: ValuesOfEntityDetails = {
  description: "",
  name: "",
};

const getDefaultValuesOfEntityDetails = (entity: ValuesOfEntityDetails): ValuesOfEntityDetails => ({
  description: entity.description,
  name: entity.name,
});

const FIELD_MAP_OF_ENTITY_DETAILS = {
  description: "description",
  name: "name",
} as const;

const FIELDS_OF_ENTITY_DETAILS = Object.values(FIELD_MAP_OF_ENTITY_DETAILS);
type FieldOfEntityDetails = (typeof FIELDS_OF_ENTITY_DETAILS)[number];

const DESCRIPTION_PLACEHOLDER =
  "Tabletop game for 2 players, on a square board of 8x8 slots. Each player has a specific set of pieces.";

const FieldsOfEntityDetails = withFieldGroup<
  ValuesOfEntityDetails,
  never,
  PropsOfFieldsOfEntityDetails
>({
  defaultValues: DEFAULT_VALUES_OF_ENTITY_DETAILS,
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

export {
  DEFAULT_VALUES_OF_ENTITY_DETAILS,
  FieldsOfEntityDetails,
  FIELD_MAP_OF_ENTITY_DETAILS,
  FIELDS_OF_ENTITY_DETAILS,
  getDefaultValuesOfEntityDetails,
};
export type { FieldOfEntityDetails, ValuesOfEntityDetails };
