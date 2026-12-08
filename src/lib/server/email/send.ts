import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { env } from "../env";
import { log } from "../log";

export type Mail = { to: string; subject: string; html: string; text: string; idempotencyKey: string };

/**
 * Sends through Resend. The Idempotency-Key makes a retried send (e.g. after a
 * timeout where Resend actually accepted the first request) deliver only once.
 * Without RESEND_API_KEY outside production, mail is written to a temp folder.
 */
export async function sendMail(mail: Mail): Promise<void> {
  const { RESEND_API_KEY, EMAIL_FROM, EMAIL_REPLY_TO } = env();
  if (!RESEND_API_KEY) {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_MOCK_PAYMENTS !== "true") {
      throw new Error("RESEND_API_KEY is not configured");
    }
    const dir = path.join(os.tmpdir(), "dunesday-mail");
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `${mail.idempotencyKey}.html`);
    await writeFile(file, mail.html);
    log("info", "email.dev_written", { to: mail.to, subject: mail.subject, file });
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": mail.idempotencyKey,
    },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [mail.to],
      reply_to: EMAIL_REPLY_TO || undefined,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
}
