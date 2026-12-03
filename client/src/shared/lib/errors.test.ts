import { describe, expect, it } from "vite-plus/test";

import { getMessageOfError } from "@/shared/lib/errors";

describe("getMessageOfError", () => {
  it("returns the message of an Error instance", () => {
    expect(getMessageOfError(new Error("Request failed"), "Fallback")).toBe("Request failed");
  });

  it("returns a non-empty string error directly", () => {
    expect(getMessageOfError("The operation was rejected.", "Fallback")).toBe(
      "The operation was rejected.",
    );
  });

  it("uses the fallback for empty and non-string values", () => {
    expect(getMessageOfError(" ", "Fallback")).toBe("Fallback");
    expect(getMessageOfError({ message: "Request failed" }, "Fallback")).toBe("Fallback");
  });
});
