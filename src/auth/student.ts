import { and, count, desc, eq, gt, lt, sql } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";

import type * as schema from "../db/schema";
import { emailCodes, students, studentSessions } from "../db/schema";

type Db = LibSQLDatabase<typeof schema>;

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

export const limits = {
  codeLifetime: 10 * minute,
  sessionLifetime: 30 * day,
  resendWait: minute,
  triesPerCode: 5,
  codesPerEmailPerHour: 5,
  // Students on one campus often share an IP address, so this is generous.
  codesPerIpPerHour: 30,
  // Brevo's free plan sends 300 a day and queues the rest, which would arrive late.
  codesPerDay: 290,
};

export type RequestResult = "sent" | "wait" | "too-many" | "daily-limit" | "send-failed";
export type VerifyResult = { ok: true; token: string } | { ok: false; reason: "wrong" | "expired" };

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

async function hmac(key: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const imported = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", imported, encoder.encode(message))));
}

async function hashToken(token: string): Promise<string> {
  return hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))),
  );
}

function sameText(a: string, b: string): boolean {
  let difference = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

function newCode(): string {
  const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
  return String(value % 1_000_000).padStart(6, "0");
}

// Emails a fresh six-digit code. Only a keyed hash of the code is stored.
export async function requestCode(
  db: Db,
  input: {
    email: string;
    ip: string;
    secret: string;
    send: (code: string) => Promise<void>;
    now?: number;
  },
): Promise<RequestResult> {
  const now = input.now ?? Date.now();
  const ipHash = await hmac(input.secret, `ip:${input.ip}`);
  await db.delete(emailCodes).where(lt(emailCodes.createdAt, now - day));

  const countSince = async (since: number, match?: ReturnType<typeof eq>) => {
    const [row] = await db
      .select({ total: count() })
      .from(emailCodes)
      .where(and(gt(emailCodes.createdAt, since), match));
    return row?.total ?? 0;
  };
  const thisEmail = eq(emailCodes.email, input.email);
  if ((await countSince(now - limits.resendWait, thisEmail)) > 0) return "wait";
  if ((await countSince(now - hour, thisEmail)) >= limits.codesPerEmailPerHour) return "too-many";
  if ((await countSince(now - hour, eq(emailCodes.ipHash, ipHash))) >= limits.codesPerIpPerHour) {
    return "too-many";
  }
  if ((await countSince(now - day)) >= limits.codesPerDay) return "daily-limit";

  const code = newCode();
  const [row] = await db
    .insert(emailCodes)
    .values({
      email: input.email,
      codeHash: await hmac(input.secret, `code:${input.email}:${code}`),
      ipHash,
      createdAt: now,
      expiresAt: now + limits.codeLifetime,
    })
    .returning({ id: emailCodes.id });

  try {
    await input.send(code);
  } catch (error) {
    console.error("Failed to send a sign-in code", error);
    if (row) await db.delete(emailCodes).where(eq(emailCodes.id, row.id));
    return "send-failed";
  }
  return "sent";
}

// Checks the newest code for this email and, if it matches, signs the student in.
export async function verifyCode(
  db: Db,
  input: { email: string; code: string; secret: string; now?: number },
): Promise<VerifyResult> {
  const now = input.now ?? Date.now();
  const [latest] = await db
    .select()
    .from(emailCodes)
    .where(eq(emailCodes.email, input.email))
    .orderBy(desc(emailCodes.id))
    .limit(1);
  if (!latest) return { ok: false, reason: "expired" };

  // Count the try before comparing, so parallel guesses can't get extra tries.
  const usable = and(
    eq(emailCodes.id, latest.id),
    eq(emailCodes.used, false),
    gt(emailCodes.expiresAt, now),
  );
  const [attempt] = await db
    .update(emailCodes)
    .set({ attempts: sql`${emailCodes.attempts} + 1` })
    .where(and(usable, lt(emailCodes.attempts, limits.triesPerCode)))
    .returning({ codeHash: emailCodes.codeHash });
  if (!attempt) return { ok: false, reason: "expired" };

  const given = await hmac(input.secret, `code:${input.email}:${input.code}`);
  if (!sameText(given, attempt.codeHash)) return { ok: false, reason: "wrong" };

  // Each code signs in once, even if two requests arrive together.
  const spent = await db
    .update(emailCodes)
    .set({ used: true })
    .where(usable)
    .returning({ id: emailCodes.id });
  if (spent.length === 0) return { ok: false, reason: "expired" };

  await db
    .insert(students)
    .values({ email: input.email, verifiedAt: now })
    .onConflictDoUpdate({ target: students.email, set: { verifiedAt: now } });
  const [student] = await db
    .select({ id: students.id })
    .from(students)
    .where(eq(students.email, input.email));
  if (!student) throw new Error("failed to save the student");

  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await db.delete(studentSessions).where(lt(studentSessions.expiresAt, now));
  await db.insert(studentSessions).values({
    tokenHash: await hashToken(token),
    studentId: student.id,
    expiresAt: now + limits.sessionLifetime,
  });
  return { ok: true, token };
}

export async function findStudent(db: Db, token: string, now = Date.now()) {
  const [row] = await db
    .select({ id: students.id, email: students.email, submissionId: students.submissionId })
    .from(studentSessions)
    .innerJoin(students, eq(students.id, studentSessions.studentId))
    .where(
      and(
        eq(studentSessions.tokenHash, await hashToken(token)),
        gt(studentSessions.expiresAt, now),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function endSession(db: Db, token: string): Promise<void> {
  await db.delete(studentSessions).where(eq(studentSessions.tokenHash, await hashToken(token)));
}
