/**
 * App feedback (Me > Send feedback). Every message is saved first, then
 * emailed to the team (FEEDBACK_TO) with Reply-To set to the sender, so a
 * reply from the inbox reaches them. Without email (a self-hosted server),
 * or if the send fails, the message is still kept in the Feedback table.
 */
import type { SendFeedbackBody, SendFeedbackResponse } from "@trevana/contracts";
import { FEEDBACK_KIND_LABELS, FEEDBACK_PER_DAY, feedbackEmail } from "@trevana/domain";
import type { Deps } from "../../deps.js";
import { AppError, forbidden, notFound } from "../../errors.js";

const DAY_MS = 86_400_000;

export async function sendFeedback(
  deps: Deps,
  userId: string,
  body: SendFeedbackBody,
  userAgent: string | undefined,
): Promise<SendFeedbackResponse> {
  const now = deps.now();
  const user = await deps.db.user.findUnique({
    where: { id: userId },
    include: {
      memberships: { where: { active: true }, include: { family: true } },
    },
  });
  if (!user) throw notFound("USER_NOT_FOUND", "Account not found.");
  // Kid profiles on a family device have no address to reply to; a parent can send it.
  if (!user.email) {
    throw forbidden("FEEDBACK_NEEDS_EMAIL", "Ask a parent to send feedback from their profile.");
  }
  const recent = await deps.db.feedback.count({
    where: { userId, createdAt: { gt: new Date(now.getTime() - DAY_MS) } },
  });
  if (recent >= FEEDBACK_PER_DAY) {
    throw new AppError(
      429,
      "TOO_MUCH_FEEDBACK",
      "Thanks for all the feedback! You can send more tomorrow, or email hello@trevana.app.",
    );
  }

  const agent = userAgent?.slice(0, 300);
  const row = await deps.db.feedback.create({
    data: {
      userId,
      kind: body.kind,
      message: body.message,
      createdAt: now,
      ...(agent && { userAgent: agent }),
    },
  });

  if (!deps.email.available) return { status: "saved" };
  const families = user.memberships.map(
    (m) => `${m.family.name} (${m.role === "PARENT" ? "parent" : "kid"})`,
  );
  const context = [
    `Family: ${families.length > 0 ? families.join(", ") : "none yet"}`,
    `Browser: ${agent ?? "unknown"}`,
    `Sent: ${now.toISOString()}`,
    `User id: ${user.id}`,
    `Feedback id: ${row.id}`,
  ];
  try {
    await deps.email.send({
      to: deps.config.email.feedbackTo,
      replyTo: user.email,
      ...feedbackEmail({
        kindLabel: FEEDBACK_KIND_LABELS[body.kind],
        name: user.displayName,
        email: user.email,
        message: body.message,
        context,
        appUrl: deps.config.appUrl,
      }),
    });
  } catch {
    return { status: "saved" };
  }
  await deps.db.feedback.update({ where: { id: row.id }, data: { emailedAt: deps.now() } });
  return { status: "sent" };
}
