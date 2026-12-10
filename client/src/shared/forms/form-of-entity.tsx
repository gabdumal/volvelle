import { useContextOfForm } from "@/shared/forms/context-of-form";
import {
  LayoutOfFormOfEntity,
  type PropsOfLayoutOfFormOfEntity,
} from "@/shared/forms/layout/layout-of-form-of-entity";

type PropsOfFormOfEntity = Omit<PropsOfLayoutOfFormOfEntity, "isSubmitting" | "onSubmit">;

const FormOfEntity = (props: PropsOfFormOfEntity) => {
  const form = useContextOfForm();

  return (
    <form.Subscribe
      selector={(state) => ({ isDirty: state.isDirty, isSubmitting: state.isSubmitting })}
    >
      {(state) => (
        <LayoutOfFormOfEntity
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
        </LayoutOfFormOfEntity>
      )}
    </form.Subscribe>
  );
};

export { FormOfEntity };
export type { PropsOfFormOfEntity };
