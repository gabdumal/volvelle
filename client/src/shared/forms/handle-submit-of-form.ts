import type { SubmitEvent } from "react";

interface PropsOfHandlingFormSubmission {
  event: SubmitEvent<HTMLFormElement>;
  submit: () => Promise<unknown>;
}

const handleSubmitOfForm = async ({ event, submit }: PropsOfHandlingFormSubmission) => {
  event.preventDefault();
  const formElement = event.currentTarget;

  await submit().then(() => {
    window.requestAnimationFrame(() => {
      formElement.querySelector<HTMLElement>('[aria-invalid="true"]:not([disabled])')?.focus();
    });
  });
};

export { handleSubmitOfForm };
export type { PropsOfHandlingFormSubmission };
