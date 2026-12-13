import { it, expect } from "vitest";
import { mergeDraft } from "./drafts";
it("combines independent edits and keeps disk line endings", () => {
  expect(mergeDraft("a\nb\nc\n", "A\nb\nc\n", "a\r\nb\r\nC\r\n")).toBe(
    "A\r\nb\r\nC\r\n",
  );
  expect(mergeDraft("a", "A", "B")).toBeNull();
});
