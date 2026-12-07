import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { type PropsWithChildren, useState } from "react";
import { describe, expect, it } from "vite-plus/test";

import type { DtoOfVariant, DtoOfVariantCatalogue } from "@/shared/api/generated/variants/commands";

import {
  ProviderOfVariantWorkspaceState,
  useStateOfVariantWorkspace,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/state-of-variant-workspace";
import { useVariantActivationDraft } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/use-variant-activation-draft";

const COUNT_OF_PLAYERS = 2;
const COUNT_OF_VARIANTS = 2;
const COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS = COUNT_OF_VARIANTS;
const COUNT_OF_SUCCESSFUL_AUTOMATIC_BASE_CONFIGURATIONS = COUNT_OF_VARIANTS;
const COUNT_OF_FAILED_AUTOMATIC_BASE_CONFIGURATIONS = 0;
const COUNT_OF_INITIAL_HIDDEN_VARIANTS = 1;
const COUNT_OF_INITIAL_INCLUDED_VARIANTS = 1;
const COUNT_OF_HIDDEN_VARIANTS_AFTER_INCLUSION = 0;
const ID_OF_PROTOTYPE = "prototype";
const ID_OF_DEFAULT_ORIGIN = "default-origin";
const INDEX_OF_FIRST_DECLARATION = 0;
const PRIORITY_OF_DEFAULT_ORIGIN = 0;
const ID_OF_FIRST_VARIANT = "first-variant";
const ID_OF_SECOND_VARIANT = "second-variant";

const ORIGIN_OF_DEFAULT_GAME = {
  displayName: "Default Game",
  idOfOriginDefinition: ID_OF_DEFAULT_ORIGIN,
  kind: "defaultGame",
} as const;

const createVariant = (id: string, isActive = false): DtoOfVariant => ({
  fingerprint: `sha256:${id}`,
  id,
  idOfPrototype: ID_OF_PROTOTYPE,
  isActive,
  metadataOfGame: {
    countOfBoardSites: null,
    countOfPlayers: COUNT_OF_PLAYERS,
    name: "Test game",
  },
  name: id,
  notes: "",
  optionSelections: [],
  optionsInEffect: [],
  origins: [ORIGIN_OF_DEFAULT_GAME],
});

const createCatalogue = (variants: readonly DtoOfVariant[]): DtoOfVariantCatalogue => ({
  countOfAutomaticBaseConfigurations: COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS,
  countOfFailedAutomaticBaseConfigurations: COUNT_OF_FAILED_AUTOMATIC_BASE_CONFIGURATIONS,
  countOfSuccessfulAutomaticBaseConfigurations: COUNT_OF_SUCCESSFUL_AUTOMATIC_BASE_CONFIGURATIONS,
  diagnostics: [],
  idOfPrototype: ID_OF_PROTOTYPE,
  inspection: {
    categoriesOfOptions: [],
    defaultOptionsInEffect: [],
    metadataOfGame: {
      countOfBoardSites: null,
      countOfPlayers: COUNT_OF_PLAYERS,
      name: "Test game",
    },
    originDefinitions: [
      {
        categories: [],
        declarationOrder: INDEX_OF_FIRST_DECLARATION,
        displayName: "Default Game",
        id: ID_OF_DEFAULT_ORIGIN,
        idOfPrototype: ID_OF_PROTOTYPE,
        kind: "defaultGame",
        priority: PRIORITY_OF_DEFAULT_ORIGIN,
      },
    ],
  },
  variants: [...variants],
});

const wrapper = ({ children }: PropsWithChildren) => (
  <ProviderOfVariantWorkspaceState>{children}</ProviderOfVariantWorkspaceState>
);

const useDraftWithWorkspace = (variants: readonly DtoOfVariant[]) => {
  const draft = useVariantActivationDraft({ variants });
  const { setViewOfVariantWorkspace, viewOfVariantWorkspace } = useStateOfVariantWorkspace();

  return { draft, setViewOfVariantWorkspace, viewOfVariantWorkspace };
};

const VARIANT_INCLUDED_INITIALLY = createVariant(ID_OF_FIRST_VARIANT, true);
const VARIANT_HIDDEN_INITIALLY = createVariant(ID_OF_SECOND_VARIANT);
const INITIAL_VARIANTS = [VARIANT_INCLUDED_INITIALLY, VARIANT_HIDDEN_INITIALLY];

interface PropsOfDraftConsumer {
  variants: readonly DtoOfVariant[];
}

const DraftConsumer = ({ variants }: PropsOfDraftConsumer) => {
  const draft = useVariantActivationDraft({ variants });

  return (
    <>
      <button
        onClick={() => {
          draft.setActivationOfVariant(ID_OF_SECOND_VARIANT, true);
        }}
        type="button"
      >
        Stage activation
      </button>
      <output aria-label="Unsaved activation updates">{draft.updatesOfActivation.length}</output>
    </>
  );
};

interface PropsOfDraftHarness {
  variants: readonly DtoOfVariant[];
}

const DraftHarness = ({ variants }: PropsOfDraftHarness) => {
  const [isDraftMounted, setIsDraftMounted] = useState(true);

  return (
    <>
      <button
        onClick={() => {
          setIsDraftMounted((current) => !current);
        }}
        type="button"
      >
        Toggle draft
      </button>
      {isDraftMounted ? <DraftConsumer variants={variants} /> : null}
    </>
  );
};

describe("useVariantActivationDraft", () => {
  it("derives the initial activation counts and no pending updates", () => {
    const { result } = renderHook(() => useDraftWithWorkspace(INITIAL_VARIANTS), { wrapper });

    expect(result.current.draft.countsOfActivation).toEqual({
      countOfHiddenVariants: COUNT_OF_INITIAL_HIDDEN_VARIANTS,
      countOfIncludedVariants: COUNT_OF_INITIAL_INCLUDED_VARIANTS,
    });
    expect(result.current.draft.updatesOfActivation).toEqual([]);
  });

  it("stages one activation change and derives only the changed update", () => {
    const { result } = renderHook(() => useDraftWithWorkspace(INITIAL_VARIANTS), { wrapper });

    act(() => {
      result.current.draft.setActivationOfVariant(ID_OF_SECOND_VARIANT, true);
    });

    expect(result.current.draft.updatesOfActivation).toEqual([
      { idOfVariant: ID_OF_SECOND_VARIANT, isActive: true },
    ]);
    expect(result.current.draft.countsOfActivation).toEqual({
      countOfHiddenVariants: COUNT_OF_HIDDEN_VARIANTS_AFTER_INCLUSION,
      countOfIncludedVariants: COUNT_OF_VARIANTS,
    });
    expect(
      result.current.draft.variantsWithActivation.find(
        (variant) => variant.id === ID_OF_SECOND_VARIANT,
      )?.isActive,
    ).toBe(true);
  });

  it("applies bulk activation only to the supplied filtered variants", () => {
    const { result } = renderHook(() => useDraftWithWorkspace(INITIAL_VARIANTS), { wrapper });

    act(() => {
      result.current.draft.setActivationOfVariants([VARIANT_HIDDEN_INITIALLY], true);
    });

    expect(result.current.draft.updatesOfActivation).toEqual([
      { idOfVariant: ID_OF_SECOND_VARIANT, isActive: true },
    ]);
    expect(
      result.current.draft.variantsWithActivation.find(
        (variant) => variant.id === ID_OF_FIRST_VARIANT,
      )?.isActive,
    ).toBe(true);
    expect(
      result.current.draft.variantsWithActivation.find(
        (variant) => variant.id === ID_OF_SECOND_VARIANT,
      )?.isActive,
    ).toBe(true);
  });

  it("discards the draft and returns the workspace to the Included tab", () => {
    const { result } = renderHook(() => useDraftWithWorkspace(INITIAL_VARIANTS), { wrapper });

    act(() => {
      result.current.setViewOfVariantWorkspace("manage");
      result.current.draft.setActivationOfVariant(ID_OF_SECOND_VARIANT, true);
    });

    act(() => {
      result.current.draft.discardChanges();
    });

    expect(result.current.draft.updatesOfActivation).toEqual([]);
    expect(
      result.current.draft.variantsWithActivation.find(
        (variant) => variant.id === ID_OF_SECOND_VARIANT,
      )?.isActive,
    ).toBe(false);
    expect(result.current.viewOfVariantWorkspace).toBe("included");
  });

  it("preserves staged activation changes when the workspace content unmounts", () => {
    render(
      <ProviderOfVariantWorkspaceState>
        <DraftHarness variants={INITIAL_VARIANTS} />
      </ProviderOfVariantWorkspaceState>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Stage activation" }));
    expect(screen.getByLabelText("Unsaved activation updates").textContent).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: "Toggle draft" }));
    expect(screen.queryByLabelText("Unsaved activation updates")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Toggle draft" }));
    expect(screen.getByLabelText("Unsaved activation updates").textContent).toBe("1");
  });

  it("uses the saved catalogue as the new baseline and returns to Included", () => {
    const savedVariants = [VARIANT_INCLUDED_INITIALLY, createVariant(ID_OF_SECOND_VARIANT, true)];
    const { rerender, result } = renderHook(({ variants }) => useDraftWithWorkspace(variants), {
      initialProps: { variants: INITIAL_VARIANTS },
      wrapper,
    });

    act(() => {
      result.current.setViewOfVariantWorkspace("manage");
      result.current.draft.setActivationOfVariant(ID_OF_SECOND_VARIANT, true);
      result.current.draft.applySavedCatalogue(createCatalogue(savedVariants));
    });
    rerender({ variants: savedVariants });

    expect(result.current.draft.updatesOfActivation).toEqual([]);
    expect(result.current.draft.countsOfActivation.countOfIncludedVariants).toBe(COUNT_OF_VARIANTS);
    expect(result.current.viewOfVariantWorkspace).toBe("included");
  });
});
