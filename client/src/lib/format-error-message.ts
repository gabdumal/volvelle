import { emptyText, firstIndex, secondIndex } from "./definitions";

const formatErrorMessage = (message: unknown, fallback: string): string => {
  const rawMessage = (() => {
    if (typeof message === "string") {
      return message;
    } else if (message instanceof Error) {
      return message.message;
    }
    return "";
  })();

  const normalizedMessage = (rawMessage.trim() || fallback.trim()).replace(
    /\s+/gu,
    " ",
  );

  if (normalizedMessage.length === emptyText) {
    return "An unexpected error occurred.";
  }

  const firstCharacter = normalizedMessage.charAt(firstIndex).toUpperCase();
  const capitalizedMessage =
    firstCharacter + normalizedMessage.slice(secondIndex);

  return /[.!?…]$/u.test(capitalizedMessage)
    ? capitalizedMessage
    : `${capitalizedMessage}.`;
};

export { formatErrorMessage };
