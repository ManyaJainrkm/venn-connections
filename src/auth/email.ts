export type EmailConfig = { apiKey: string; from: string };

// Sends the sign-in code through Brevo's transactional email API.
// https://developers.brevo.com/reference/send-transac-email
export async function sendCodeEmail(config: EmailConfig, to: string, code: string): Promise<void> {
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": config.apiKey,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: "Venn", email: config.from },
      to: [{ email: to }],
      subject: `${code} is your Venn code`,
      textContent: `Your Venn code is ${code}. It works for 10 minutes.\n\nIf you didn't ask for this, you can ignore this email.`,
      htmlContent: `<p>Your Venn code is</p><p style="font-size:32px;letter-spacing:6px"><strong>${code}</strong></p><p>It works for 10 minutes. If you didn't ask for this, you can ignore this email.</p>`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`Brevo refused the email: ${response.status} ${await response.text()}`);
  }
}
