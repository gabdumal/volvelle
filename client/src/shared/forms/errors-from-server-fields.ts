interface ErrorFromServerFieldOfFormOfEntity {
  field: null | string;
  message: string;
}

interface PropsOfApplyingErrorFromServerField<
  TField extends string,
> extends ErrorFromServerFieldOfFormOfEntity {
  allowedFields: readonly TField[];
  setFieldError: (field: TField, message: string) => void;
}

const applyErrorFromServerField = <TField extends string>({
  allowedFields,
  field,
  message,
  setFieldError,
}: PropsOfApplyingErrorFromServerField<TField>): boolean => {
  for (const allowedField of allowedFields) {
    if (allowedField === field) {
      setFieldError(allowedField, message);
      return true;
    }
  }

  return false;
};

export { applyErrorFromServerField };
export type { ErrorFromServerFieldOfFormOfEntity };
