import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageResponse } from "@/components/ai-elements/message";
import { Checkbox } from "@/components/ui/checkbox";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { updateTaskCheckbox } from "@/lib/firebase/storage";
import { setTaskChecked, taskLines } from "@/lib/stella/tasks";

export function TaskReply({
  text,
  threadId,
  messageId,
  onChange,
}: {
  text: string;
  threadId: string;
  messageId: string | undefined;
  onChange: (text: string) => void;
}) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (input: { messageId: string; line: number; checked: boolean }) => {
      const uid = getFirebaseAuth().currentUser?.uid;
      if (!uid) throw new Error("Sign in required.");
      return updateTaskCheckbox(uid, threadId, input.messageId, input.line, input.checked);
    },
    onSuccess: ({ content }) => {
      onChange(content);
      void queryClient.invalidateQueries({ queryKey: ["stella", "thread", threadId] });
    },
    onError: () => toast.error("Couldn't save this task. Please try again."),
  });
  const tasks = taskLines(text);
  if (!tasks.length) {
    return <MessageResponse className="stella-message-response">{text}</MessageResponse>;
  }
  const done = tasks.filter((task) => task.checked).length;
  const blocks: React.ReactNode[] = [];
  let prose: string[] = [];
  const flush = (key: number) => {
    if (prose.some((line) => line.trim())) {
      blocks.push(
        <MessageResponse key={`text-${key}`} className="stella-message-response">
          {prose.join("\n")}
        </MessageResponse>,
      );
    }
    prose = [];
  };
  text.split("\n").forEach((line, index) => {
    const task = tasks.find((item) => item.line === index);
    if (!task) {
      prose.push(line);
      return;
    }
    flush(index);
    blocks.push(
      <label
        key={index}
        className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border/60 bg-background/40 px-3 py-2.5"
      >
        <Checkbox
          aria-label={task.label}
          checked={task.checked}
          disabled={(threadId !== "guest" && !messageId) || mutation.isPending}
          className="mt-1 shrink-0 data-[state=checked]:border-orb data-[state=checked]:bg-orb data-[state=checked]:text-background"
          onCheckedChange={(checked) => {
            if (threadId === "guest") {
              onChange(setTaskChecked(text, index, checked === true));
            } else if (messageId) {
              mutation.mutate({ messageId, line: index, checked: checked === true });
            }
          }}
        />
        <span
          className={
            task.checked ? "min-w-0 break-words text-muted-foreground line-through" : "min-w-0 break-words"
          }
        >
          {task.label}
        </span>
      </label>,
    );
  });
  flush(-1);
  return (
    <div className="grid gap-2" aria-label="Task list">
      <div className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
        <span>
          {done} of {tasks.length} completed
        </span>
        <span>
          {threadId === "guest"
            ? "This visit only"
            : mutation.isPending
              ? "Saving…"
              : !messageId
                ? "Waiting to save…"
                : "Saved in this conversation"}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Task completion"
        aria-valuemin={0}
        aria-valuemax={tasks.length}
        aria-valuenow={done}
        className="h-1 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full bg-orb" style={{ width: `${(done / tasks.length) * 100}%` }} />
      </div>
      {blocks}
    </div>
  );
}