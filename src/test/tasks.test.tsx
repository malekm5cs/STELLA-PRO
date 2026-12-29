import { describe, expect, it } from "vitest";
import { taskLines, setTaskChecked } from "@/lib/stella/tasks";

describe("usable to-do lists", () => {
  const list = "## My day\n- [ ] Buy groceries\n- [x] Email Sam\nKeep it simple.";
  it("reads pending and completed tasks", () => {
    expect(taskLines(list)).toEqual([
      { line: 1, label: "Buy groceries", checked: false },
      { line: 2, label: "Email Sam", checked: true },
    ]);
  });
  it("checks and unchecks only the requested task without changing the notes", () => {
    const checked = setTaskChecked(list, 1, true);
    expect(checked).toBe(list.replace("[ ]", "[x]"));
    expect(setTaskChecked(checked, 1, false)).toBe(list);
  });
  it("rejects edits to non-task lines", () => {
    expect(() => setTaskChecked(list, 0, true)).toThrow();
  });
  it("does not turn code samples into tasks", () => {
    const code = "```md\n- [ ] Sample\n```\n- [ ] Real task";
    expect(taskLines(code)).toEqual([{ line: 3, label: "Real task", checked: false }]);
    expect(() => setTaskChecked(code, 1, true)).toThrow();
  });
});