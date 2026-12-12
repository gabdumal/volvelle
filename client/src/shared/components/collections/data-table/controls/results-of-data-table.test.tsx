import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { ResultsOfDataTable } from "@/shared/components/collections/data-table/controls/results-of-data-table";

const EXPECTED_COUNT_OF_NUMERIC_VALUES = 2;

describe("ResultsOfDataTable", () => {
  it("applies tabular numerals to counts without styling the descriptive label", () => {
    render(
      <ResultsOfDataTable
        countOfItems={9}
        label={
          <>
            of <span className="tabular-nums">12</span> included
          </>
        }
      />,
    );

    const status = screen.getByRole("status");
    const numericValues = status.querySelectorAll(".tabular-nums");

    expect(status).toHaveTextContent("9 of 12 included");
    expect(status).not.toHaveClass("tabular-nums");
    expect(numericValues).toHaveLength(EXPECTED_COUNT_OF_NUMERIC_VALUES);
    expect(numericValues[0]).toHaveTextContent("9");
    expect(numericValues[1]).toHaveTextContent("12");
  });
});
