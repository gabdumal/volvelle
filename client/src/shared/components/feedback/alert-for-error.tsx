import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfAlertForError {
  error: unknown;
  fallbackDescription: string;
  title: string;
}

const AlertForError = ({ error, fallbackDescription, title }: PropsOfAlertForError) => (
  <Alert variant="destructive">
    <AlertTitle>{title}</AlertTitle>
    <AlertDescription>{getMessageOfError(error, fallbackDescription)}</AlertDescription>
  </Alert>
);

export { AlertForError };
export type { PropsOfAlertForError };
