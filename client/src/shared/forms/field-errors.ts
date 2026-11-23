import { EMPTY } from "@/shared/lib/utils";

const FALLBACK_FIELD_ERROR_MESSAGE = "Invalid value.";

const getMessageOfFieldError = (error: unknown): string => {
  if (typeof error === "string") {
    if (error.length > EMPTY) {
      return error;
    }

    return FALLBACK_FIELD_ERROR_MESSAGE;
  }

  if (error instanceof Error) {
    if (error.message.length > EMPTY) {
      return error.message;
    }

    return FALLBACK_FIELD_ERROR_MESSAGE;
  }

  if (typeof error === "object" && error !== null && "message" in error) {
    const { message } = error;

    if (typeof message === "string" && message.length > EMPTY) {
      return message;
    }
  }

  return FALLBACK_FIELD_ERROR_MESSAGE;
};

const getMessagesOfFieldErrors = (errors: readonly unknown[]): string[] => {
  const messages = errors.map(getMessageOfFieldError);

  return [...new Set(messages)];
};

export { getMessagesOfFieldErrors };
