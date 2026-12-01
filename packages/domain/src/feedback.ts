/**
 * App feedback (Me > Send feedback): a short message to the people who make
 * Trevana. It's saved, and emailed to the team with the sender's address as
 * Reply-To, so a reply goes straight back to them.
 */

export const FEEDBACK_KINDS = ["IDEA", "PROBLEM", "OTHER"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_KIND_LABELS: Record<FeedbackKind, string> = {
  IDEA: "Idea",
  PROBLEM: "Problem",
  OTHER: "Something else",
};

/** Long enough for a detailed bug report; short enough to read. */
export const FEEDBACK_MAX_LENGTH = 4000;

/** Per person, per 24 hours: generous for real feedback, a ceiling for accidents. */
export const FEEDBACK_PER_DAY = 10;
