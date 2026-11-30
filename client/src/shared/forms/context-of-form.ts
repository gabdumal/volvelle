import { createFormHookContexts } from "@tanstack/react-form";

const {
  fieldContext,
  formContext,
  useFieldContext,
  useFormContext: useContextOfForm,
} = createFormHookContexts();

export { fieldContext, formContext, useFieldContext, useContextOfForm };
