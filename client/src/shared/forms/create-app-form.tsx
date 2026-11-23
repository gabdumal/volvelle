import { EntityForm } from "@shared/forms/components/entity-form";
import { TextField } from "@shared/forms/components/text-field";
import { TextareaField } from "@shared/forms/components/textarea-field";
import { fieldContext, formContext } from "@shared/forms/form-context";
import { createFormHook } from "@tanstack/react-form";

const { useAppForm, withFieldGroup } = createFormHook({
  fieldComponents: { TextField, TextareaField },
  fieldContext,
  formComponents: { EntityForm },
  formContext,
});

export { useAppForm, withFieldGroup };
