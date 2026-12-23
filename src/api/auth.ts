import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, getCookie, getRequestHeader, setCookie } from "@tanstack/react-start/server";

import { sendCodeEmail } from "../auth/email";
import { currentStudent, readAuthConfig, sessionCookie } from "../auth/session";
import {
  endSession,
  limits,
  requestCode,
  verifyCode,
  type RequestResult,
  type VerifyResult,
} from "../auth/student";
import { getDb } from "../db/client";
import { normalizeCollegeEmail } from "../lib/college-email";

export type AuthStatus = { enabled: boolean; email: string | null; hasProfile: boolean };

const cookieOptions = {
  httpOnly: true,
  secure: !import.meta.env.DEV,
  sameSite: "lax",
  path: "/",
} as const;

export const getAuthStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthStatus> => {
    const { enabled, student } = await currentStudent();
    return { enabled, email: student?.email ?? null, hasProfile: student?.submissionId != null };
  },
);

export const sendCode = createServerFn({ method: "POST" })
  .validator((input: { email: string }) => ({ email: normalizeCollegeEmail(input?.email) }))
  .handler(async ({ data }): Promise<RequestResult | "not-college" | "off"> => {
    const { email } = data;
    if (!email) return "not-college";
    const config = await readAuthConfig();
    if (!config.enabled) return "off";
    return requestCode(await getDb(), {
      email,
      ip: getRequestHeader("cf-connecting-ip") ?? "local",
      secret: config.secret,
      send: async (code) => {
        if (config.email) await sendCodeEmail(config.email, email, code);
        else console.log(`[venn] sign-in code for ${email}: ${code}`);
      },
    });
  });

export const confirmCode = createServerFn({ method: "POST" })
  .validator((input: { email: string; code: string }) => ({
    email: normalizeCollegeEmail(input?.email),
    code: String(input?.code ?? "").replace(/\s/g, ""),
  }))
  .handler(async ({ data }): Promise<Exclude<VerifyResult, { ok: true }> | { ok: true }> => {
    const config = await readAuthConfig();
    if (!config.enabled || !data.email) return { ok: false, reason: "expired" };
    if (!/^\d{6}$/.test(data.code)) return { ok: false, reason: "wrong" };
    const result = await verifyCode(await getDb(), {
      email: data.email,
      code: data.code,
      secret: config.secret,
    });
    if (!result.ok) return result;
    setCookie(sessionCookie, result.token, {
      ...cookieOptions,
      maxAge: limits.sessionLifetime / 1000,
    });
    return { ok: true };
  });

export const signOut = createServerFn({ method: "POST" }).handler(async () => {
  const token = getCookie(sessionCookie);
  if (token) await endSession(await getDb(), token);
  deleteCookie(sessionCookie, cookieOptions);
});
