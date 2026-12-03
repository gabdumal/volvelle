import {
  PageForEntityFormLayout,
  type PropsOfPageForEntityFormLayout,
} from "@/shared/forms/components/page-for-entity-form-layout";
import { useContextOfForm } from "@/shared/forms/context-of-form";

type PropsOfPageForEntityForm = Omit<PropsOfPageForEntityFormLayout, "isSubmitting" | "onSubmit">;

const PageForEntityForm = (props: PropsOfPageForEntityForm) => {
  const form = useContextOfForm();

  return (
    <form.Subscribe
      selector={(state) => ({ isDirty: state.isDirty, isSubmitting: state.isSubmitting })}
    >
      {(state) => (
        <PageForEntityFormLayout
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
        </PageForEntityFormLayout>
      )}
    </form.Subscribe>
  );
};

export { PageForEntityForm };
export type { PropsOfPageForEntityForm };
