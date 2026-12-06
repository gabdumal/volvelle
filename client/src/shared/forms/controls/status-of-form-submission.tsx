interface PropsOfStatusOfFormSubmission {
  isSubmitting: boolean;
  message: string;
}

const StatusOfFormSubmission = ({ isSubmitting, message }: PropsOfStatusOfFormSubmission) => (
  <span aria-live="polite" className="sr-only" role="status">
    {isSubmitting ? message : ""}
  </span>
);

export { StatusOfFormSubmission };
export type { PropsOfStatusOfFormSubmission };
