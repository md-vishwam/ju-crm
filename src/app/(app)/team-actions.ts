"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { CrmError } from "@/lib/customers";
import { sydneyDay } from "@/lib/inquiry-rules";
import { addTask, completeTask, markNoteSeen, TaskInput } from "@/lib/team";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};
const itemId = (f: FormData, k: string) => z.string().regex(/^[0-9a-f]{24}$/, "That item is not there. Reload the page and try again.").parse(str(f, k));

/** Runs one change from the Follow-ups page and goes back to it, to the same view, with what happened. */
async function home(f: FormData, fn: () => Promise<string>, at: string): Promise<never> {
  const base = str(f, "who") === "all" ? "/?who=all" : "/";
  const join = base.includes("?") ? "&" : "?";
  let note: string;
  try {
    note = await fn();
  } catch (e) {
    const msg = e instanceof CrmError ? e.message : e instanceof z.ZodError ? (e.issues[0]?.message ?? "Check the form.") : null;
    if (msg === null) throw e;
    redirect(`${base}${join}error=${encodeURIComponent(msg)}#${at}`);
  }
  revalidatePath("/");
  redirect(`${base}${join}note=${encodeURIComponent(note)}#${at}`);
}

export async function homeTaskDoneAction(f: FormData) {
  const user = await requireUser();
  return home(f, async () => `Done: ${(await completeTask(user, itemId(f, "taskId"))).text}`, "tasks");
}

export async function homeNoteSeenAction(f: FormData) {
  const user = await requireUser();
  return home(f, async () => {
    await markNoteSeen(user, itemId(f, "noteId"));
    return "Marked as seen.";
  }, "notes");
}

/** A task on its own, not about any one customer. */
export async function homeAddTaskAction(f: FormData) {
  const user = await requireUser();
  return home(f, async () => {
    const name = await addTask(user, TaskInput.parse({ text: str(f, "text"), forId: str(f, "forId"), dueOn: str(f, "dueOn") }), sydneyDay(new Date()));
    return name === user.name ? "Task added for you." : `Task added for ${name}.`;
  }, "tasks");
}
