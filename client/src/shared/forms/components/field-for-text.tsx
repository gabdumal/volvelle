import {
  FieldForString,
  type PropsOfFieldForString,
} from "@/shared/forms/components/field-for-string";

type PropsOfFieldForText = Omit<PropsOfFieldForString, "control" | "rows" | "trimForCounter">;

const FieldForText = (props: PropsOfFieldForText) => (
  <FieldForString {...props} control="input" trimForCounter />
);

export { FieldForText };
