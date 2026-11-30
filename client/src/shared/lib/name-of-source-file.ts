import { AT_LEAST_ONE, EMPTY, INDEX_OF_FIRST } from "@/shared/lib/utils";

const INVALID_CHARACTERS_OF_SOURCE_FILE_NAME = new Set([
  "<",
  ">",
  ":",
  '"',
  "/",
  "\\",
  "|",
  "?",
  "*",
]);
const NAME_OF_RESERVED_WINDOWS_DEVICE =
  /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9]|COM[¹²³]|LPT[¹²³])$/u;
const MAX_CODE_POINT_OF_ASCII_CONTROL = 0x1f;
const MIN_CODE_POINT_OF_EXTENDED_CONTROL = 0x7f;
const MAX_CODE_POINT_OF_EXTENDED_CONTROL = 0x9f;
const MIN_CODE_POINT_OF_SURROGATE = 0xd800;
const MAX_CODE_POINT_OF_SURROGATE = 0xdfff;

const containsInvalidCharacterOfSourceFileName = (value: string): boolean => {
  for (const character of value) {
    const codePoint = character.codePointAt(INDEX_OF_FIRST) ?? INDEX_OF_FIRST;
    const isAsciiControl = codePoint <= MAX_CODE_POINT_OF_ASCII_CONTROL;
    const isExtendedControl =
      codePoint >= MIN_CODE_POINT_OF_EXTENDED_CONTROL &&
      codePoint <= MAX_CODE_POINT_OF_EXTENDED_CONTROL;
    const isLoneSurrogate =
      codePoint >= MIN_CODE_POINT_OF_SURROGATE && codePoint <= MAX_CODE_POINT_OF_SURROGATE;

    if (
      isAsciiControl ||
      isExtendedControl ||
      isLoneSurrogate ||
      INVALID_CHARACTERS_OF_SOURCE_FILE_NAME.has(character)
    ) {
      return true;
    }
  }

  return false;
};

const isValidNameOfSourceFile = (nameOfFile: string): boolean => {
  if (
    nameOfFile.length === EMPTY ||
    containsInvalidCharacterOfSourceFileName(nameOfFile) ||
    nameOfFile.trim() !== nameOfFile ||
    nameOfFile.endsWith(".")
  ) {
    return false;
  }

  const extensionSeparator = nameOfFile.lastIndexOf(".");
  if (
    extensionSeparator <= INDEX_OF_FIRST ||
    nameOfFile.slice(extensionSeparator + AT_LEAST_ONE).toLowerCase() !== "lud"
  ) {
    return false;
  }

  const stem = nameOfFile.slice(INDEX_OF_FIRST, extensionSeparator);
  const firstStemSegment = (stem.split(".")[INDEX_OF_FIRST] ?? stem).replace(/[ .]+$/u, "");
  return !NAME_OF_RESERVED_WINDOWS_DEVICE.test(firstStemSegment.toUpperCase());
};

export { isValidNameOfSourceFile };
