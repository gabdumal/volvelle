import { useContextOfForm } from "@/shared/forms/context-of-form";
import {
  FormForEntityLayout,
  type PropsOfFormForEntityLayout,
} from "@/shared/forms/layout/form-for-entity-layout";

type PropsOfFormForEntity = Omit<PropsOfFormForEntityLayout, "isSubmitting" | "onSubmit">;

const FormForEntity = (props: PropsOfFormForEntity) => {
  const form = useContextOfForm();

  return (
    <form.Subscribe
      selector={(state) => ({ isDirty: state.isDirty, isSubmitting: state.isSubmitting })}
    >
      {(state) => (
        <FormForEntityLayout
          {...props}
          isSubmitDisabled={
            props.isSubmitDisabled === true || (props.mode === "edit" && !state.isDirty)
          }
          isSubmitting={state.isSubmitting}
          onSubmit={async () => {
            await form.handleSubmit();
          }}
        >
          {props.children}
        </FormForEntityLayout>
      )}
    </form.Subscribe>
  );
};

export { FormForEntity };
export type { PropsOfFormForEntity };
