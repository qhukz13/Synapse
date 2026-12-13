import { it, expect } from "vitest";
import { parseRows } from "./StudyFile";
it("preserves delimited values, doubled quotes and embedded newlines", () => {
  expect(parseRows('a,b\r\n"1,2","two""\nlines"\r\n', ",")).toEqual([
    ["a", "b"],
    ["1,2", 'two"\nlines'],
  ]);
  expect(parseRows("a\tb\t", "\t")).toEqual([["a", "b", ""]]);
  expect(parseRows("x\n".repeat(900), ",")).toHaveLength(501);
});
