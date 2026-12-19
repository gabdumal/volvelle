type TabOfPrototype = "overview" | "variants";

const KEY_OF_LAST_PROTOTYPE_TAB = "prototype.lastTab";

const isTabOfPrototype = (value: unknown): value is TabOfPrototype =>
  value === "overview" || value === "variants";

export { type TabOfPrototype, isTabOfPrototype, KEY_OF_LAST_PROTOTYPE_TAB };
