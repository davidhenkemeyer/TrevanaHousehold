import { describe, expect, it } from "vitest";
import { type Session, useTestApp } from "../../test/harness.js";

describe("app feedback", () => {
  const t = useTestApp();

  const send = (session: Session, body: unknown) =>
    t.request("POST", "/v1/feedback", { body, session });
  const code = (res: { json: <T>() => T }) => res.json<{ error: { code: string } }>().error.code;

  it("saves it and emails the team, with replies going to the sender", async () => {
    const mom = await t.signup({ email: "pat@example.com", displayName: "Pat Rivera" });
    await t.createFamily(mom, "The Riveras");
    const res = await send(mom, { kind: "PROBLEM", message: "  The photo button is stuck.  " });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "sent" });

    const email = t.email.messages.at(-1);
    expect(email).toMatchObject({
      to: "hello@trevana.app",
      replyTo: "pat@example.com",
      subject: "Trevana feedback (Problem) from Pat",
    });
    expect(email?.text).toContain("The photo button is stuck.");
    expect(email?.text).toContain("Family: The Riveras (parent)");

    const rows = await t.db.feedback.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "PROBLEM", message: "The photo button is stuck." });
    expect(rows[0]?.emailedAt).not.toBeNull();
  });

  it("keeps the message when the email can't be sent", async () => {
    const mom = await t.signup();
    t.email.failing = true;
    const res = await send(mom, { kind: "IDEA", message: "Dark mode is great" });
    expect(res.json()).toEqual({ status: "saved" });
    const [row] = await t.db.feedback.findMany();
    expect(row?.emailedAt).toBeNull();
  });

  it("refuses empty messages, kid profiles without an email, and more than 10 a day", async () => {
    const mom = await t.signup();
    expect((await send(mom, { kind: "OTHER", message: "   " })).statusCode).toBe(400);

    const family = await t.createFamily(mom);
    const kid = await t.addChild(mom, family.family.id, { displayName: "Billy" });
    const billy = await t.switchTo(mom, family.family.id, kid.id);
    const fromKid = await send(billy, { kind: "IDEA", message: "More XP!" });
    expect(fromKid.statusCode).toBe(403);
    expect(code(fromKid)).toBe("FEEDBACK_NEEDS_EMAIL");

    // The per-minute limit is per IP; the daily one is per person, counted from saved rows.
    await t.db.feedback.createMany({
      data: Array.from({ length: 10 }, () => ({
        userId: mom.user.id,
        kind: "IDEA" as const,
        message: "x",
        createdAt: t.deps().now(),
      })),
    });
    const tooMany = await send(mom, { kind: "IDEA", message: "one more" });
    expect(tooMany.statusCode).toBe(429);
    expect(code(tooMany)).toBe("TOO_MUCH_FEEDBACK");
  });
});
