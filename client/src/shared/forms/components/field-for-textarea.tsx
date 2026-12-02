import {
  FieldForString,
  type PropsOfFieldForString,
} from "@/shared/forms/components/field-for-string";

type PropsOfFieldForTextarea = Omit<
  PropsOfFieldForString,
  "autoComplete" | "control" | "max" | "min" | "step" | "trimForCounter"
>;

const FieldForTextarea = (props: PropsOfFieldForTextarea) => (
  <FieldForString {...props} control="textarea" />
);

export { FieldForTextarea };
