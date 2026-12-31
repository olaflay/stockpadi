import nodemailer from "nodemailer";
import { describe, expect, it } from "vitest";
import { parseSenderAddress } from "./mailer.js";

describe("mailer & Nodemailer v11 address compatibility", () => {
  it("parses formatted sender names cleanly without dropping the address", () => {
    expect(parseSenderAddress('"OjaPadi, Store Ops" <ops@example.com>')).toEqual({
      name: "OjaPadi, Store Ops",
      email: "ops@example.com",
    });
    expect(parseSenderAddress("alerts@example.com").email).toBe("alerts@example.com");
  });

  it("formats structured sender objects safely under Nodemailer v11 strict parser", async () => {
    const transporter = nodemailer.createTransport({ jsonTransport: true });
    const sender = parseSenderAddress('"Mama\'s Provisions, Ltd." <noreply@example.com>');
    const info = await transporter.sendMail({
      from: { name: sender.name, address: sender.email },
      to: "owner@example.com",
      subject: "Verification",
      text: "Hello",
      signal: AbortSignal.timeout(5_000),
    });

    const parsed = JSON.parse(info.message) as { from: { name: string; address: string }; to: Array<{ address: string }> };
    expect(parsed.from).toEqual({ name: "Mama's Provisions, Ltd.", address: "noreply@example.com" });
    expect(parsed.to[0]?.address).toBe("owner@example.com");
  });
});
