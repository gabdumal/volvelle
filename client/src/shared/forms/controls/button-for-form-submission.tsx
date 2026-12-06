import { Button } from "@/shared/components/ui/button";

interface PropsOfButtonForFormSubmission {
  disabled?: boolean;
  form?: string;
  isSubmitting: boolean;
  label: string;
  labelWhileSubmitting: string;
}

const ButtonForFormSubmission = ({
  disabled = false,
  form,
  isSubmitting,
  label,
  labelWhileSubmitting,
}: PropsOfButtonForFormSubmission) => (
  <Button disabled={disabled || isSubmitting} form={form} type="submit">
    {isSubmitting ? labelWhileSubmitting : label}
  </Button>
);

export { ButtonForFormSubmission };
export type { PropsOfButtonForFormSubmission };
