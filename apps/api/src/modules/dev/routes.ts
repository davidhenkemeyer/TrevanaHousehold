/**
 * Development helpers. Registered only when config.devTools is on (never in
 * production) and emails are going to the in-memory outbox instead of Resend.
 *
 *   GET /v1/dev/outbox?to=<email>   recent emails, newest first, with the
 *                                   one-tap link in each, so you (and the
 *                                   end-to-end tests) can follow sign-in links.
 *   GET /v1/dev/texts?to=<+1...>     recent texts, newest first (when Twilio isn't set up).
 */
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { type Outbox, linkIn } from "../../lib/email/outbox.js";
import type { SmsOutbox } from "../../lib/sms/outbox.js";

export const devRoutes: FastifyPluginAsyncZod<{ outbox: Outbox; texts?: SmsOutbox }> = async (
  app,
  { outbox, texts },
) => {
  app.get(
    "/dev/outbox",
    {
      schema: {
        querystring: z.object({ to: z.string().optional() }),
        response: {
          200: z.object({
            messages: z.array(
              z.object({
                to: z.string(),
                subject: z.string(),
                text: z.string(),
                link: z.string().nullable(),
                sentAt: z.string(),
              }),
            ),
          }),
        },
      },
    },
    async (request) => {
      const to = request.query.to?.trim().toLowerCase();
      const messages = outbox.messages
        .filter((m) => to === undefined || m.to === to)
        .slice()
        .reverse()
        .map((m) => ({
          to: m.to,
          subject: m.subject,
          text: m.text,
          link: linkIn(m),
          sentAt: m.sentAt,
        }));
      return { messages };
    },
  );

  if (texts) {
    app.get(
      "/dev/texts",
      {
        schema: {
          querystring: z.object({ to: z.string().optional() }),
          response: {
            200: z.object({
              messages: z.array(z.object({ to: z.string(), body: z.string(), sentAt: z.string() })),
            }),
          },
        },
      },
      async (request) => {
        const to = request.query.to?.trim();
        return {
          messages: texts.messages
            .filter((m) => to === undefined || m.to === to)
            .slice()
            .reverse(),
        };
      },
    );
  }
};
