interface ServerFieldErrorOfFormOfEntity {
  field: null | string | undefined;
  message: string;
}

interface PropsOfApplyServerFieldError<
  TField extends string,
> extends ServerFieldErrorOfFormOfEntity {
  allowedFields: readonly TField[];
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
export type { PropsOfApplyServerFieldError, ServerFieldErrorOfFormOfEntity };
