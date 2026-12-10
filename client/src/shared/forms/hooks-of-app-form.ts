import { createFormHook } from "@tanstack/react-form";

import { fieldContext, formContext } from "@/shared/forms/context-of-form";
import { FieldForNumber } from "@/shared/forms/fields/field-for-number";
import { FieldForText } from "@/shared/forms/fields/field-for-text";
import { FieldForTextarea } from "@/shared/forms/fields/field-for-textarea";
import { FormOfEntity } from "@/shared/forms/form-of-entity";

const { useAppForm, withFieldGroup, withForm } = createFormHook({
  fieldComponents: { FieldForNumber, FieldForText, FieldForTextarea },
  fieldContext,
  formComponents: { FormOfEntity },
  formContext,
});

export { useAppForm, withFieldGroup, withForm };
