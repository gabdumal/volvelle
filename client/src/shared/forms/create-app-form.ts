import { createFormHook } from "@tanstack/react-form";

import { FormOfEntity } from "@/shared/forms/components/form-of-entity";
import { TextField } from "@/shared/forms/components/text-field";
import { TextareaField } from "@/shared/forms/components/textarea-field";
import { fieldContext, formContext } from "@/shared/forms/form-context";

const { useAppForm, withFieldGroup, withForm } = createFormHook({
  fieldComponents: { TextField, TextareaField },
  fieldContext,
  formComponents: { FormOfEntity },
  formContext,
});

export { useAppForm, withFieldGroup, withForm };
