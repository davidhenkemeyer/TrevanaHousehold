import {
  BOARD_STATES,
  CHORE_ACTIONS,
  CHORE_KINDS,
  CHORE_STATUSES,
  DIRECT_ACTIONS,
  PRIORITIES,
  REVIEW_DECISIONS,
  REVIEW_POLICIES,
  isPlainDate,
} from "@trevana/domain";
import { z } from "zod";
import { checklistItemSchema } from "./chores.js";
import { idSchema, isoDateTimeSchema } from "./common.js";
import { MAX_SUBMISSION_PHOTOS, photoSchema, uploadIdsSchema } from "./uploads.js";

export const plainDateSchema = z
  .string()
  .refine(isPlainDate, { message: "Expected a real date as YYYY-MM-DD" });

export const personSchema = z.object({
  membershipId: idSchema,
  displayName: z.string(),
  avatarColor: z.string(),
});
export type Person = z.infer<typeof personSchema>;

export const reviewSchema = z.object({
  id: idSchema,
  action: z.enum(REVIEW_DECISIONS),
  note: z.string().nullable(),
  annotations: z.unknown().nullable(),
  /** Null for automatic approvals. */
  reviewer: personSchema.nullable(),
  batch: z.boolean(),
  createdAt: isoDateTimeSchema,
});
export type Review = z.infer<typeof reviewSchema>;

export const submissionSchema = z.object({
  id: idSchema,
  instanceId: idSchema,
  submittedBy: personSchema,
  submittedAt: isoDateTimeSchema,
  checklist: z.array(z.object({ itemId: idSchema, text: z.string(), checked: z.boolean() })),
  /** e.g. { checked: 2, total: 3 } → "2/3 tasks completed". */
  checklistSummary: z.object({ checked: z.int(), total: z.int() }),
  /** Proof photos (signed URLs). Empty after they expire. */
  photos: z.array(photoSchema),
  /** The photos were deleted (90 days after review). */
  photosExpired: z.boolean(),
  reviews: z.array(reviewSchema),
});
export type Submission = z.infer<typeof submissionSchema>;

/** One dated occurrence, as shown in the Today view and lists. */
export const instanceSchema = z.object({
  id: idSchema,
  choreId: idSchema,
  choreName: z.string(),
  description: z.string(),
  /** Situational trigger, e.g. "After dinner". */
  cue: z.string().nullable(),
  occurrenceDate: plainDateSchema,
  availableAt: isoDateTimeSchema,
  dueAt: isoDateTimeSchema,
  status: z.enum(CHORE_STATUSES),
  isLate: z.boolean(),
  kind: z.enum(CHORE_KINDS),
  /** OPEN: on the job board (no assignee yet). CLAIMED: taken from it. */
  board: z.enum(BOARD_STATES),
  /** Effective priority: HIGH when late or sent back for rework. */
  priority: z.enum(PRIORITIES),
  effortMinutes: z.int(),
  rewardAmount: z.int(),
  /** XP each assignee earns when it's approved. */
  xp: z.int(),
  requiresPhoto: z.boolean(),
  /** "Make it look like this": the chore's reference photo, if it has one. */
  referencePhotoUrl: z.string().nullable(),
  reviewPolicy: z.enum(REVIEW_POLICIES),
  /** The chore's current checklist, for the submit screen. */
  checklist: z.array(checklistItemSchema),
  assignees: z.array(personSchema),
  /** What the signed-in member can do now (drives buttons and voice prompts). */
  availableActions: z.array(z.enum(CHORE_ACTIONS)),
  /** Most recent parent decision, e.g. rework feedback to show the kid. */
  latestReview: reviewSchema.nullable(),
});
export type Instance = z.infer<typeof instanceSchema>;

export const instanceDetailSchema = instanceSchema.extend({
  submissions: z.array(submissionSchema),
  events: z.array(
    z.object({
      action: z.string(),
      fromStatus: z.enum(CHORE_STATUSES),
      toStatus: z.enum(CHORE_STATUSES),
      /** Null when the system acted. */
      actor: personSchema.nullable(),
      createdAt: isoDateTimeSchema,
    }),
  ),
});
export type InstanceDetail = z.infer<typeof instanceDetailSchema>;

export const instanceParamsSchema = z.object({ familyId: idSchema, instanceId: idSchema });

export const agendaQuerySchema = z.object({
  /** Default: today in the family's time zone. */
  date: plainDateSchema.optional(),
  /** Only this member's chores. Default: everyone's. */
  memberId: idSchema.optional(),
});
export const agendaResponseSchema = z.object({
  date: plainDateSchema,
  items: z.array(instanceSchema),
});
export type AgendaResponse = z.infer<typeof agendaResponseSchema>;

export const instanceListQuerySchema = z.object({
  from: plainDateSchema,
  to: plainDateSchema,
  memberId: idSchema.optional(),
  status: z.enum(CHORE_STATUSES).optional(),
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const instanceListSchema = z.object({
  items: z.array(instanceSchema),
  nextCursor: z.string().nullable(),
});
export type InstanceList = z.infer<typeof instanceListSchema>;

export const instanceActionBodySchema = z.strictObject({ action: z.enum(DIRECT_ACTIONS) });
export type InstanceActionBody = z.infer<typeof instanceActionBodySchema>;

export const submitBodySchema = z.strictObject({
  /** Items not listed count as unchecked. Partial submissions are allowed. */
  checklist: z
    .array(z.strictObject({ itemId: idSchema, checked: z.boolean() }))
    .max(20)
    .default([]),
  /** Proof photos, as ids from POST /uploads (purpose SUBMISSION), uploaded by the submitter. */
  photoUploadIds: uploadIdsSchema(MAX_SUBMISSION_PHOTOS).default([]),
});
export type SubmitBody = z.infer<typeof submitBodySchema>;

export const submitResponseSchema = z.object({
  instance: instanceSchema,
  submission: submissionSchema,
});
export type SubmitResponse = z.infer<typeof submitResponseSchema>;

export const replanResponseSchema = z.object({ created: z.int(), removed: z.int() });
export type ReplanResponse = z.infer<typeof replanResponseSchema>;

export const WEEK_LOAD_MAX_DAYS = 14;

export const weekLoadQuerySchema = z.object({
  /** First day. Default: today in the family's time zone. */
  from: plainDateSchema.optional(),
  days: z.coerce.number().int().min(1).max(WEEK_LOAD_MAX_DAYS).default(7),
});

/** Capacity vs. assigned chore minutes per day and member (the parents' week view). */
export const weekLoadSchema = z.object({
  from: plainDateSchema,
  days: z.array(
    z.object({
      date: plainDateSchema,
      /** One entry per active member, in family order. */
      members: z.array(
        z.object({
          membershipId: idSchema,
          capacityMinutes: z.int(),
          assignedMinutes: z.int(),
          overCapacity: z.boolean(),
        }),
      ),
    }),
  ),
  /** Active "always the same people" chores whose owners have all left: nobody gets them. */
  choresWithoutOwners: z.array(z.object({ id: idSchema, name: z.string() })),
});
export type WeekLoad = z.infer<typeof weekLoadSchema>;
