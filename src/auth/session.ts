import { getCookie } from "@tanstack/react-start/server";

import { getDb, readSecret } from "../db/client";
import { emailCodes } from "../db/schema";
import type { EmailConfig } from "./email";
import { findStudent } from "./student";

export const sessionCookie = "venn_session";

// Verification is on once the Brevo key, the sender address and the new tables all
// exist. Until then the site keeps working as an open demo. In local development
// without a key, codes are printed in the terminal instead of emailed.
export async function readAuthConfig(): Promise<{
  enabled: boolean;
  secret: string;
  email: EmailConfig | null;
}> {
  const apiKey = await readSecret("BREVO_API_KEY");
  const from = await readSecret("EMAIL_FROM");
  const email = apiKey && from ? { apiKey, from } : null;
  if (!email && !import.meta.env.DEV) return { enabled: false, secret: "", email: null };
  try {
    const db = await getDb();
    await db.select({ id: emailCodes.id }).from(emailCodes).limit(1);
  } catch (error) {
    console.error("Email verification is off: its tables are missing", error);
    return { enabled: false, secret: "", email: null };
  }
  return { enabled: true, secret: email?.apiKey ?? "local-development", email };
}

export async function currentStudent() {
  const { enabled } = await readAuthConfig();
  const token = getCookie(sessionCookie);
  if (!enabled || !token) return { enabled, student: null };
  return { enabled, student: await findStudent(await getDb(), token) };
}
