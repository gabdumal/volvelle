import { describe, expect, it, vi } from "vite-plus/test";

import { type DefinitionOfEntity, classifyErrorOfEntityLoad } from "@/shared/lib/entity";

const DEFINITION_OF_TEST_ENTITY = {
  isLoadError: (error: unknown) => error instanceof Error && error.name === "LoadError",
  isNotFoundError: (error: unknown) => error instanceof Error && error.name === "NotFoundError",
  names: { indefiniteArticle: "a", plural: "resources", singular: "resource" },
} satisfies DefinitionOfEntity;

describe("classifyErrorOfEntityLoad", () => {
  it("gives not-found errors precedence over general load errors", () => {
    const definition = {
      ...DEFINITION_OF_TEST_ENTITY,
      isLoadError: vi.fn(() => true),
      isNotFoundError: vi.fn(() => true),
    } satisfies DefinitionOfEntity;

    expect(classifyErrorOfEntityLoad(definition, new Error())).toBe("not-found");
    expect(definition.isLoadError).not.toHaveBeenCalled();
  });

  it("classifies recognized resource loading failures", () => {
    const loadError = new Error("Request failed");
    loadError.name = "LoadError";

    expect(classifyErrorOfEntityLoad(DEFINITION_OF_TEST_ENTITY, loadError)).toBe("load-error");
  });

  it("leaves unexpected errors distinguishable from resource failures", () => {
    expect(classifyErrorOfEntityLoad(DEFINITION_OF_TEST_ENTITY, new TypeError("Bug"))).toBe(
      "unexpected",
    );
  });
});
