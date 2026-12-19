"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { CrmError } from "@/lib/customers";
import { createPackage, PackageInput, updatePackage, uploaded } from "@/lib/packages";

export interface PackageFormState {
  /** Goes up with every answer, so the form shows what was typed again. */
  n: number;
  error?: string;
  values?: Record<string, string>;
}

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};
const strings = (f: FormData, k: string) => f.getAll(k).filter((v): v is string => typeof v === "string");

/** Adds a package or saves changes to one. */
export async function savePackageAction(prev: PackageFormState, f: FormData): Promise<PackageFormState> {
  const user = await requireUser();
  const values = Object.fromEntries(["name", "destinations", "nights", "summary", "notes", "active"].map((k) => [k, str(f, k)]));
  const back = (error: string): PackageFormState => ({ n: prev.n + 1, error, values });

  const input = PackageInput.safeParse({
    name: str(f, "name"),
    destinations: str(f, "destinations"),
    nights: str(f, "nights"),
    summary: str(f, "summary"),
    dayTitles: strings(f, "dayTitle"),
    dayTexts: strings(f, "dayText"),
    notes: str(f, "notes"),
  });
  if (!input.success) return back(input.error.issues[0]?.message ?? "Check the form.");

  let goTo: string;
  try {
    const file = uploaded(f.get("file"));
    if (str(f, "mode") === "edit") {
      const id = z.string().regex(/^[0-9a-f]{24}$/).parse(str(f, "packageId"));
      await updatePackage(user, id, input.data, { file, removeFile: str(f, "removeFile") === "1", active: str(f, "active") !== "no" });
      goTo = `/packages/${id}?note=${encodeURIComponent("Saved.")}`;
    } else {
      const id = await createPackage(user, input.data, file);
      goTo = `/packages/${id}?note=${encodeURIComponent("Package added.")}`;
    }
  } catch (e) {
    if (e instanceof CrmError) return back(e.message);
    throw e;
  }
  revalidatePath("/packages");
  redirect(goTo);
}
