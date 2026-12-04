import { createFormHook } from "@tanstack/react-form";

import { FieldForNumber } from "@/shared/forms/components/field-for-number";
import { FieldForText } from "@/shared/forms/components/field-for-text";
import { FieldForTextarea } from "@/shared/forms/components/field-for-textarea";
import { FormForEntity } from "@/shared/forms/components/form-for-entity";
import { fieldContext, formContext } from "@/shared/forms/context-of-form";

const { useAppForm, withFieldGroup, withForm } = createFormHook({
  fieldComponents: { FieldForNumber, FieldForText, FieldForTextarea },
  fieldContext,
  formComponents: { FormForEntity },
  formContext,
});

export { useAppForm, withFieldGroup, withForm };
