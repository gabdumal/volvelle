import { createFormHook } from "@tanstack/react-form";

import { PageToFillFormForEntity } from "@/shared/forms/components/page-to-fill-form-for-entity";
import { TextField } from "@/shared/forms/components/text-field";
import { TextareaField } from "@/shared/forms/components/textarea-field";
import { fieldContext, formContext } from "@/shared/forms/form-context";

const { useAppForm, withFieldGroup, withForm } = createFormHook({
  fieldComponents: { TextField, TextareaField },
  fieldContext,
  formComponents: { FormOfEntity: PageToFillFormForEntity },
  formContext,
});

export { useAppForm, withFieldGroup, withForm };
