import { FieldForString, type PropsOfFieldForString } from "@/shared/forms/fields/field-for-string";

type PropsOfFieldForNumber = Omit<
  PropsOfFieldForString,
  "autoComplete" | "control" | "maxGraphemes" | "rows" | "trimForCounter"
>;

const FieldForNumber = (props: PropsOfFieldForNumber) => (
  <FieldForString {...props} control="number" />
);

export { FieldForNumber };
export type { PropsOfFieldForNumber };
