interface PropsOfApplyServerFieldError<TField extends string> {
  allowedFields: readonly TField[];
  field?: null | string;
  message: string;
  setFieldError: (field: TField, message: string) => void;
}

const applyServerFieldError = <TField extends string>({
  allowedFields,
  field,
  message,
  setFieldError,
}: PropsOfApplyServerFieldError<TField>): boolean => {
  for (const allowedField of allowedFields) {
    if (allowedField === field) {
      setFieldError(allowedField, message);
      return true;
    }
  }

  return false;
};

export { applyServerFieldError };
export type { PropsOfApplyServerFieldError };
