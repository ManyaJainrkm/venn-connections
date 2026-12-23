// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendCodeEmail } from "@/auth/email";
import { endSession, findStudent, limits, requestCode, verifyCode } from "@/auth/student";
import * as schema from "@/db/schema";
import { normalizeCollegeEmail } from "@/lib/college-email";

const secret = "test-secret";
const email = "asha@college.ac.in";
const start = 1_800_000_000_000;
const minute = 60_000;

let folder: string;
let client: Client;
let db: ReturnType<typeof drizzle<typeof schema>>;
let sent: string[];

// Uses the real setup scripts, so a mistake in them fails here first.
beforeEach(async () => {
  folder = mkdtempSync(path.join(tmpdir(), "venn-"));
  client = createClient({ url: `file:${path.join(folder, "test.db")}` });
  await client.executeMultiple(readFileSync("deploy/turso-setup.sql", "utf8"));
  await client.executeMultiple(readFileSync("deploy/turso-email-verification.sql", "utf8"));
  db = drizzle(client, { schema });
  sent = [];
});
afterEach(() => {
  client.close();
  rmSync(folder, { recursive: true, force: true });
  vi.unstubAllGlobals();
});

const ask = (now = start, to = email, ip = "1.1.1.1") =>
  requestCode(db, { email: to, ip, secret, now, send: async (code) => void sent.push(code) });
const lastCode = () => sent.at(-1) ?? "";
const wrongCode = () => (lastCode() === "000000" ? "111111" : "000000");
const check = (code: string, now = start) => verifyCode(db, { email, code, secret, now });

describe("college addresses", () => {
  it.each(["a@mit.edu", "a@cs.mit.edu", "a@du.ac.in", "a@iit.edu.in", "a@ox.ac.uk"])(
    "accepts %s",
    (address) => expect(normalizeCollegeEmail(address)).toBe(address),
  );
  it.each(["a@gmail.com", "a@edu", "a@mit.edu.evil.com", "a@fakeedu.com", "a b@mit.edu", ""])(
    "rejects %s",
    (address) => expect(normalizeCollegeEmail(address)).toBeNull(),
  );
  it("treats capitals and +tags as the same inbox", () => {
    expect(normalizeCollegeEmail(" Asha+two@MIT.edu ")).toBe("asha@mit.edu");
  });
});

describe("sign-in codes", () => {
  it("signs a student in with the emailed code, then out", async () => {
    expect(await ask()).toBe("sent");
    expect(lastCode()).toMatch(/^\d{6}$/);
    const result = await check(lastCode());
    if (!result.ok) throw new Error("expected the code to work");
    expect((await findStudent(db, result.token, start))?.email).toBe(email);
    expect(await findStudent(db, result.token, start + limits.sessionLifetime)).toBeNull();
    await endSession(db, result.token);
    expect(await findStudent(db, result.token, start)).toBeNull();
  });

  it("never stores the code or the session token itself", async () => {
    await ask();
    const result = await check(lastCode());
    if (!result.ok) throw new Error("expected the code to work");
    const stored = JSON.stringify([
      await db.select().from(schema.emailCodes),
      await db.select().from(schema.studentSessions),
    ]);
    expect(stored).not.toContain(`"${lastCode()}"`);
    expect(stored).not.toContain(result.token);
  });

  it("works once only, even for simultaneous requests", async () => {
    await ask();
    const results = await Promise.all([check(lastCode()), check(lastCode())]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await check(lastCode())).toEqual({ ok: false, reason: "expired" });
  });

  it("expires after ten minutes", async () => {
    await ask();
    expect(await check(lastCode(), start + 10 * minute)).toEqual({ ok: false, reason: "expired" });
  });

  it("locks a code after five wrong tries", async () => {
    await ask();
    for (let i = 0; i < 5; i++) {
      expect(await check(wrongCode())).toEqual({ ok: false, reason: "wrong" });
    }
    expect(await check(lastCode())).toEqual({ ok: false, reason: "expired" });
  });

  it("only accepts the newest code", async () => {
    await ask();
    const first = lastCode();
    await ask(start + 2 * minute);
    if (first !== lastCode()) expect((await check(first, start + 2 * minute)).ok).toBe(false);
    expect((await check(lastCode(), start + 2 * minute)).ok).toBe(true);
  });

  it("keeps one student per email across sign-ins", async () => {
    await ask();
    await check(lastCode());
    await ask(start + 2 * minute);
    await check(lastCode(), start + 2 * minute);
    expect(await db.select().from(schema.students)).toHaveLength(1);
  });
});

describe("send limits", () => {
  it("waits a minute between codes and allows five an hour", async () => {
    expect(await ask()).toBe("sent");
    expect(await ask(start + minute / 2)).toBe("wait");
    for (let i = 1; i < 5; i++) expect(await ask(start + i * 2 * minute)).toBe("sent");
    expect(await ask(start + 12 * minute)).toBe("too-many");
    expect(await ask(start + 62 * minute)).toBe("sent");
  });

  it("limits one address from emailing many inboxes", async () => {
    for (let i = 0; i < limits.codesPerIpPerHour; i++) await ask(start, `s${i}@mit.edu`);
    expect(await ask(start, "one-more@mit.edu")).toBe("too-many");
    expect(await ask(start, "one-more@mit.edu", "2.2.2.2")).toBe("sent");
  });

  it("stops before Brevo's free daily limit", async () => {
    await db.insert(schema.emailCodes).values(
      Array.from({ length: limits.codesPerDay }, (_, i) => ({
        email: `s${i}@mit.edu`,
        codeHash: "x",
        ipHash: String(i),
        createdAt: start - 1,
        expiresAt: start,
      })),
    );
    expect(await ask()).toBe("daily-limit");
  });

  it("lets the student retry straight away when sending fails", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    const failed = await requestCode(db, {
      email,
      ip: "1.1.1.1",
      secret,
      now: start,
      send: () => Promise.reject(new Error("down")),
    });
    expect(failed).toBe("send-failed");
    expect(await ask()).toBe("sent");
  });
});

describe("Brevo", () => {
  it("sends the code to the student and reports refusals", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 201 }))
      .mockResolvedValueOnce(new Response("bad key", { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    const config = { apiKey: "key", from: "venn@example.com" };
    await sendCodeEmail(config, email, "012345");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(init.headers).toMatchObject({ "api-key": "key" });
    expect(JSON.parse(String(init.body))).toMatchObject({
      sender: { email: "venn@example.com" },
      to: [{ email }],
      subject: "012345 is your Venn code",
    });
    await expect(sendCodeEmail(config, email, "012345")).rejects.toThrow("401");
  });
});
