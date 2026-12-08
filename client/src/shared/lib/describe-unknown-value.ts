import { EMPTY } from "@/shared/lib/utils";

const describeUnknownValue = (value: unknown): string => {
  try {
    if (value instanceof Error) {
      return `${value.name}: ${value.message}`;
    }

    if (typeof value === "string") {
      return value;
    }

    if (value === null) {
      return "null";
    }

    if (Array.isArray(value)) {
      return `array with ${value.length} item(s)`;
    }

    if (typeof value === "object") {
      const propertyNames = Object.keys(value);
      return propertyNames.length === EMPTY
        ? "object with no enumerable properties"
        : `object with properties: ${propertyNames.join(", ")}`;
    }

    return typeof value;
  } catch {
    return `uninspectable ${typeof value}`;
  }
};

export { describeUnknownValue };
