interface PropsOfFormSubmissionStatus {
  isSubmitting: boolean;
  message: string;
}

const FormSubmissionStatus = ({ isSubmitting, message }: PropsOfFormSubmissionStatus) => (
  <span aria-live="polite" className="sr-only" role="status">
    {isSubmitting ? message : ""}
  </span>
);

export { FormSubmissionStatus };
export type { PropsOfFormSubmissionStatus };
