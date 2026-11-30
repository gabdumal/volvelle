import { createFormHook } from "@tanstack/react-form";

import { FieldForText } from "@/shared/forms/components/field-for-text";
import { FieldForTextarea } from "@/shared/forms/components/field-for-textarea";
import { PageForEntityForm } from "@/shared/forms/components/page-for-entity-form";
import { fieldContext, formContext } from "@/shared/forms/context-of-form";

const { useAppForm, withFieldGroup, withForm } = createFormHook({
  fieldComponents: { FieldForText, FieldForTextarea },
  fieldContext,
  formComponents: { FormOfEntity: PageForEntityForm },
  formContext,
});

export { useAppForm, withFieldGroup, withForm };
