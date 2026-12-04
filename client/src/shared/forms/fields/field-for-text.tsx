import { FieldForString, type PropsOfFieldForString } from "@/shared/forms/fields/field-for-string";

type PropsOfFieldForText = Omit<
  PropsOfFieldForString,
  "control" | "max" | "min" | "rows" | "step" | "trimForCounter"
>;

const FieldForText = (props: PropsOfFieldForText) => (
  <FieldForString {...props} control="input" trimForCounter />
);

export { FieldForText };
