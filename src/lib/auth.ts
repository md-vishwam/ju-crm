import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { collections } from "./db";
import { readSession, type Session } from "./session";
import type { Role } from "./types";

/**
 * The signed-in user for this request, or null. The cookie is checked against the database,
 * so a disabled account or a changed password ends the session straight away.
 */
export const currentUser = cache(async (): Promise<Session | null> => {
  const s = await readSession();
  if (!s) return null;
  const { users } = await collections();
  const u = await users.findOne({ _id: s.uid }, { projection: { status: 1, sessionVersion: 1, name: 1, role: 1 } });
  if (!u || u.status !== "active" || (u.sessionVersion ?? 0) !== (s.sv ?? 0)) return null;
  return { uid: u._id, name: u.name, role: u.role, sv: u.sessionVersion ?? 0 };
});

/** Use at the top of every protected page, action and route handler. Pass "admin" for the admin screens. */
export async function requireUser(role?: Role): Promise<Session> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (role && user.role !== role) redirect("/");
  return user;
}

/** Where a person lands after signing in. */
export const HOME = "/";
