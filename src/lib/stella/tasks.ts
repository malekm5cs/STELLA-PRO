/** Tasks stay in the saved reply; no separate workspace or extra AI call. */
const TASK = /^(\s*[-*+]\s+\[)([ xX])(\]\s+)(.+)$/;

export function taskLines(content: string) {
  let fenced = false;
  return content.split("\n").flatMap((line, index) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const match = fenced ? null : TASK.exec(line);
    return match ? [{ line: index, label: match[4] ?? "", checked: match[2]?.toLowerCase() === "x" }] : [];
  });
}

export function setTaskChecked(content: string, line: number, checked: boolean): string {
  if (!taskLines(content).some((task) => task.line === line)) throw new Error("This task is no longer available.");
  return content.split("\n").map((text, index) => index === line
    ? text.replace(TASK, (_all, start: string, _state: string, end: string, label: string) => `${start}${checked ? "x" : " "}${end}${label}`)
    : text).join("\n");
}