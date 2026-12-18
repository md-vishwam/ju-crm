/**
 * What is stored in the database. Only the people who sign in and the plumbing so far:
 * customers, inquiries, packages, itineraries, quotes and suppliers are added as each screen is built.
 */

/** Both kinds of people are Journeys Unlimited staff. Admins also manage people, settings and backups. */
export type Role = "admin" | "staff";

export interface UserDoc {
  _id: string;
  email: string;
  name: string;
  role: Role;
  /** invited: added by an admin, has not chosen a password yet. */
  status: "invited" | "active" | "disabled";
  passwordHash?: string;
  /** Goes up when the password changes, which signs out every other session. */
  sessionVersion?: number;
  passwordChangedAt?: Date;
  createdAt: Date;
  lastLoginAt?: Date;
}

export interface TokenDoc {
  _id: string; // sha256 of the token
  type: "reset" | "invite" | "signin";
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  usedAt?: Date;
  /** Sign-in codes: sha256 of the token and the 6 digits, and wrong tries so far. */
  codeHash?: string;
  attempts?: number;
}

export interface RateLimitDoc {
  _id: string; // bucket:key
  count: number;
  resetAt: Date;
}

/** Every email the app sends. The body is kept only when it was not sent. */
export interface OutboxDoc {
  _id: string;
  kind: string;
  to: string;
  subject: string;
  status: "sent" | "not_sent" | "failed";
  providerId?: string;
  error?: string;
  html?: string;
  text?: string;
  createdAt: Date;
}

export interface SettingsDoc {
  _id: "settings";
  /** Who gets problem alerts (emails that did not go out, server errors, the nightly backup). Empty: every admin. */
  alertEmails?: string[];
  updatedAt?: Date;
  updatedBy?: string;
}
