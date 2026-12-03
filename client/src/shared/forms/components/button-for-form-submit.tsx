import { Button } from "@/shared/components/ui/button";

interface PropsOfButtonForFormSubmit {
  disabled?: boolean;
  form?: string;
  isSubmitting: boolean;
  label: string;
  labelWhileSubmitting: string;
}

const ButtonForFormSubmit = ({
  disabled = false,
  form,
  isSubmitting,
  label,
  labelWhileSubmitting,
}: PropsOfButtonForFormSubmit) => (
  <Button disabled={disabled || isSubmitting} form={form} type="submit">
    {isSubmitting ? labelWhileSubmitting : label}
  </Button>
);

export { ButtonForFormSubmit };
export type { PropsOfButtonForFormSubmit };
