import { EMPTY } from "@/shared/lib/utils";

const MESSAGE_OF_FALLBACK_FOR_FIELD_ERROR = "Invalid value.";

const getMessageOfFieldError = (error: unknown): string => {
  if (typeof error === "string" && error.length > EMPTY) {
    return error;
  }

  if (error instanceof Error && error.message.length > EMPTY) {
    return error.message;
  }

  if (typeof error === "object" && error !== null && "message" in error) {
    const { message } = error;

    if (typeof message === "string" && message.length > EMPTY) {
      return message;
    }
  }

  return MESSAGE_OF_FALLBACK_FOR_FIELD_ERROR;
};

const getMessagesOfFieldErrors = (errors: readonly unknown[]): string[] => {
  const messages = errors.map(getMessageOfFieldError);

  return [...new Set(messages)];
};

export { getMessagesOfFieldErrors };
