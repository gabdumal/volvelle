import { AT_LEAST_ONE, EMPTY, FIRST_INDEX } from "@/shared/lib/utils";

const INVALID_SOURCE_FILE_NAME_CHARACTERS = new Set(["<", ">", ":", '"', "/", "\\", "|", "?", "*"]);
const RESERVED_WINDOWS_DEVICE_NAME = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9]|COM[¹²³]|LPT[¹²³])$/u;
const MAX_ASCII_CONTROL_CODE_POINT = 0x1f;
const MIN_EXTENDED_CONTROL_CODE_POINT = 0x7f;
const MAX_EXTENDED_CONTROL_CODE_POINT = 0x9f;
const MIN_SURROGATE_CODE_POINT = 0xd800;
const MAX_SURROGATE_CODE_POINT = 0xdfff;

const containsInvalidSourceFileNameCharacter = (value: string): boolean => {
  for (const character of value) {
    const codePoint = character.codePointAt(FIRST_INDEX) ?? FIRST_INDEX;
    const isAsciiControl = codePoint <= MAX_ASCII_CONTROL_CODE_POINT;
    const isExtendedControl =
      codePoint >= MIN_EXTENDED_CONTROL_CODE_POINT && codePoint <= MAX_EXTENDED_CONTROL_CODE_POINT;
    const isLoneSurrogate =
      codePoint >= MIN_SURROGATE_CODE_POINT && codePoint <= MAX_SURROGATE_CODE_POINT;

    if (
      isAsciiControl ||
      isExtendedControl ||
      isLoneSurrogate ||
      INVALID_SOURCE_FILE_NAME_CHARACTERS.has(character)
    ) {
      return true;
    }
  }

  return false;
};

const isValidSourceFileName = (fileName: string): boolean => {
  if (
    fileName.length === EMPTY ||
    containsInvalidSourceFileNameCharacter(fileName) ||
    fileName.trim() !== fileName ||
    fileName.endsWith(".")
  ) {
    return false;
  }

  const extensionSeparator = fileName.lastIndexOf(".");
  if (
    extensionSeparator <= FIRST_INDEX ||
    fileName.slice(extensionSeparator + AT_LEAST_ONE).toLowerCase() !== "lud"
  ) {
    return false;
  }

  const stem = fileName.slice(FIRST_INDEX, extensionSeparator);
  const firstStemSegment = (stem.split(".")[FIRST_INDEX] ?? stem).replace(/[ .]+$/u, "");
  return !RESERVED_WINDOWS_DEVICE_NAME.test(firstStemSegment.toUpperCase());
};

export { isValidSourceFileName };
