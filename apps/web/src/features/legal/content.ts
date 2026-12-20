/**
 * The privacy policy and terms of service, as data (shown by app/privacy.tsx
 * and app/terms.tsx). They cover the whole Trevana suite, since Family, Team,
 * and Focus share one account; Team and Focus link here.
 *
 * Draft, written from what the code actually does (see CLAUDE.md). Before
 * publishing: fill in LEGAL_DETAILS, and have a lawyer review it, especially
 * the children's section (COPPA), sales tax, and the liability terms. When the
 * product changes what it collects or who it shares with, update this file and
 * the effective date.
 */

/** The facts only the owner can supply. Bracketed values must be replaced before launch. */
export const LEGAL_DETAILS = {
  /** Who runs Trevana: a person's legal name or a business (e.g. "Trevana LLC"). */
  operator: "NetPositive Solutions LLC",
  /** A mailing address (required by some laws and by Stripe). */
  address: "4550 Hummingbird Trail NE, Prior Lake, MN, 55372",
  /** The US state whose laws govern the terms. */
  state: "Minnesota",
  /** Where photos are stored. */
  photoStorage: "Amazon Web Services (Amazon S3, in the United States)",
  email: "hello@trevana.app",
  effective: "December 20, 2026",
} as const;

export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  /** Paragraphs after the bullets. */
  after?: string[];
}

export interface LegalDocument {
  title: string;
  intro: string[];
  sections: LegalSection[];
}

const D = LEGAL_DETAILS;

export const PRIVACY_POLICY: LegalDocument = {
  title: "Privacy policy",
  intro: [
    `Effective ${D.effective}.`,
    `Trevana is run by ${D.operator} ("we"). This policy explains what Trevana Family, Trevana Team, and Trevana Focus (together, "Trevana") collect, why, who else sees it, and the choices you have. The three apps share one account, so one policy covers them all.`,
    "The short version: we collect what the apps need to work, we never sell your information or show ads, and you can ask us to delete your account at any time.",
  ],
  sections: [
    {
      heading: "What we collect",
      paragraphs: ["Information you give us:"],
      bullets: [
        "Your account: your name, email address, and password (stored only as a secure hash, never in readable form).",
        "Trevana Family: your family's name and time zone; the people in it, their role (parent or kid), and optionally a kid's age group; kid PINs (hashed); chores, schedules, checklists, and their history; photos taken to show a chore is done, and reference photos; review notes; points, money amounts, rewards, XP, and badges.",
        "Trevana Team: your workspace and teams, invitations, tasks, comments, sprints, and the time you log; and, if you or a manager enter it, the dates you're away (only the dates, never a reason).",
        "Trevana Focus: your goals and the steps you plan, and what you log against them. Depending on your goals this can include health information, such as your weight or workouts, and spending amounts. If you plan with the coach: your conversations with it, and the facts it keeps about you to plan every goal (such as your equipment, schedule, food preferences, or health details you mention).",
        "Your settings: notification choices, the time of your daily email, and, if you turn texts on, your phone number and the wording you agreed to.",
        "If you connect Trevana Focus to Claude: which app you connected, when, and when it last used the connection.",
        "Messages you send us, such as feedback from the app, along with your browser's name and version so we can reproduce problems.",
      ],
      after: [
        "Information collected automatically: the dates and times you sign in and use each app (used to keep you signed in and to count how many people use Trevana); the technical details your browser sends with each request, such as your IP address, kept briefly in server logs; and, if you turn on browser notifications, the address your browser's push service gives us for sending them.",
      ],
    },
    {
      heading: "How we use it",
      bullets: [
        "To run the apps: schedule and assign chores and tasks, show progress, keep history, and work out streaks and rewards.",
        "To plan with you: Trevana Focus's coach uses what you tell it, and what it has kept about you, to suggest goals, plans, and advice. Nothing it suggests becomes a goal until you start it.",
        "To contact you: sign-in links, password resets, the daily summary or texts you've chosen, alerts about things waiting for you, and notices about your account or billing.",
        "To keep Trevana working and secure: preventing abuse, fixing errors, and keeping counts of sign-ups and activity so we know how the apps are used.",
        "To answer you when you write to us.",
      ],
      after: [
        "We don't sell your information, use it for advertising, or let anyone else use it for their own purposes. We don't use your photos, goals, or family details for anything but showing them to you and the people you share them with.",
      ],
    },
    {
      heading: "Who can see your information",
      bullets: [
        "Your family: the members of a family see its chores, photos, progress, and rewards. Parents manage kid profiles and review their work.",
        "Your workspace: members of a Trevana Team workspace see its tasks and comments. The time you log is visible only to you, except each task's total.",
        "Trevana Focus is private to you, unless you connect it to your own Claude (Me > Use Focus in Claude). Then Claude can read and change your Focus goals, steps, entries, and progress, and what it reads goes to Anthropic under your own agreement with them, not ours. It never sees the facts Focus's coach keeps about you. You can disconnect it at any time in Me.",
        "Nobody outside your family or workspace, except the service providers below and as the law requires.",
      ],
    },
    {
      heading: "Service providers",
      paragraphs: [
        "We use these companies to run Trevana. Each sees only what it needs to do its job, and handles it under its own privacy and security terms:",
      ],
      bullets: [
        "Fly.io (runs our servers) and Neon (our database), in the United States.",
        `${D.photoStorage} (stores photos).`,
        "Cloudflare (serves the web app and our domain).",
        "Resend (sends email).",
        "Anthropic (runs Trevana Focus's AI coach, only if you use it). It receives your messages to the coach, the facts the coach keeps about you, and the names of your current goals, to write the coach's answers. Under its commercial terms, it doesn't use them to train its models.",
        "Twilio (sends texts, only if you turn them on).",
        "Stripe (takes payments for Trevana Family and Trevana Focus; we never see or store your card number).",
        "Sentry (error reports, which we keep free of personal information).",
        "Your browser's push service, such as Google, Apple, or Mozilla, when you turn on browser notifications; and ntfy, only if you choose to get notifications there.",
      ],
      after: [
        "We may also share information if the law requires it, to protect someone's safety, or as part of a sale or merger of Trevana, in which case this policy would continue to apply to it.",
      ],
    },
    {
      heading: "Children",
      paragraphs: [
        "Trevana Family is used by parents with their children, so we take extra care with children's information.",
        "A child can't sign up for Trevana by themselves. A parent creates each kid profile and decides what goes into it: a first name, and optionally an age group. A parent can later give a kid their own sign-in, using a one-time code. Kids' chores, photos, and progress are seen only by their family.",
        "Parents can see and change their child's information in the app at any time, and remove a kid from the family (which keeps their past chores in the family's history). To have a child's information deleted completely, write to us and we'll do it within 30 days. We don't use children's information for advertising, and we don't share it except with the service providers above, to run the app.",
        "Trevana Focus is only for adults (18 and over). Trevana Team is for work.",
      ],
    },
    {
      heading: "Emails, texts, and notifications",
      paragraphs: [
        "Every email we send for the apps' daily summaries has a one-click unsubscribe link, and you can change what you get in the app's settings. Texts are sent only after you confirm your number and agree to them; reply STOP at any time to stop them. Browser notifications can be turned off in the app or in your browser.",
      ],
    },
    {
      heading: "Cookies and storage on your device",
      paragraphs: [
        "We use one cookie, which keeps you signed in. The apps also save a few settings in your browser, such as which person is using a shared family device. We don't use advertising cookies or third-party tracking.",
      ],
    },
    {
      heading: "How long we keep it",
      bullets: [
        "Chore photos are deleted automatically 90 days after they're reviewed.",
        "Everything else is kept while your account is open, so your history is there when you need it. That includes your conversations with Trevana Focus's coach; you can delete any fact the coach keeps about you at any time (Me > What your coach knows).",
        "When you ask us to delete your account, we delete your information within 30 days, including from backups. If you're part of a family or workspace, the shared history stays for the others, without your personal details.",
        "Server logs are kept for a short time, normally a few weeks.",
      ],
    },
    {
      heading: "Your choices and rights",
      paragraphs: [
        `You can see and change most of your information in the app. To get a copy of your information, correct something you can't change yourself, or delete your account, email ${D.email} from the address on your account. We'll answer within 30 days.`,
        "Depending on where you live (for example California, or the European Union and United Kingdom), you may have further rights, such as to object to how we use your information or to complain to a data protection authority. We honor these requests wherever you live.",
      ],
    },
    {
      heading: "Security",
      paragraphs: [
        "Passwords and PINs are stored only as secure hashes, connections are encrypted, photos are shared only through links that expire, and sign-in links work once. No system is perfectly secure, so if we ever learn of a breach that affects your information, we'll tell you promptly.",
      ],
    },
    {
      heading: "Where your information is stored",
      paragraphs: [
        "Trevana is run from the United States, and your information is stored there. If you use Trevana from elsewhere, your information is transferred to the United States.",
      ],
    },
    {
      heading: "Changes to this policy",
      paragraphs: [
        "If we change this policy, we'll update the date at the top. If a change matters, such as collecting something new or sharing it differently, we'll email you before it takes effect.",
      ],
    },
    {
      heading: "Contact",
      paragraphs: [`Questions or requests: ${D.email}, or write to ${D.operator}, ${D.address}.`],
    },
  ],
};

export const TERMS_OF_SERVICE: LegalDocument = {
  title: "Terms of service",
  intro: [
    `Effective ${D.effective}.`,
    `These terms are an agreement between you and ${D.operator} ("we") for using Trevana Family, Trevana Team, and Trevana Focus (together, "Trevana"). By creating an account or using Trevana, you agree to them and to our privacy policy. If you don't agree, please don't use Trevana.`,
  ],
  sections: [
    {
      heading: "Your account",
      bullets: [
        "You need to be at least 18 to create an account, except a kid's own sign-in, which a parent sets up. Trevana Focus is only for adults.",
        "Give accurate information, keep your password private, and tell us if you think someone else has used your account. You're responsible for what happens in your account.",
        "If you use Trevana Team for an organization, you confirm you're allowed to accept these terms for it.",
      ],
    },
    {
      heading: "Families and children",
      paragraphs: [
        "In Trevana Family, parents create and manage kid profiles. As a parent, you confirm you're the child's parent or legal guardian, or have their permission, and you're responsible for how your children use Trevana. You can change or remove a kid profile at any time.",
      ],
    },
    {
      heading: "Your content",
      paragraphs: [
        "What you put into Trevana (chores, photos, tasks, goals, comments) stays yours. You give us permission to store it, copy it as needed to run the service (for example, in backups), and show it to you and the people you share it with. That permission ends when you delete it or your account, apart from backups, which roll off within 30 days.",
        "Only upload what you have the right to share, and nothing illegal or hurtful.",
      ],
    },
    {
      heading: "Acceptable use",
      paragraphs: ["Please don't:"],
      bullets: [
        "break the law, or harm, harass, or exploit anyone, especially children;",
        "try to get into accounts, families, or workspaces that aren't yours, or probe, overload, or disrupt Trevana;",
        "use Trevana to send spam, or copy or resell it.",
      ],
      after: ["We may suspend or close an account that does these things."],
    },
    {
      heading: "Plans, trials, and billing",
      bullets: [
        "Trevana Family has a free plan (Basic) and a paid plan (Pro). New families get 30 days of Pro free, with no card needed; afterwards Pro features pause unless a parent subscribes.",
        "Trevana Family Pro costs $4.99 a month or $34.99 a year in US dollars, plus any sales tax. Trevana Team plans and prices are shown in the app before you subscribe.",
        "Trevana Focus starts with 30 days of Gold free, with no card needed. Its plans, in US dollars plus any sales tax: Basic (1 active goal) $3.99 a month or $29.99 a year; Silver (3 active goals) $6.99 a month or $54.99 a year; Gold (5 active goals) $9.99 a month or $79.99 a year. Each plan includes a monthly amount of use of the AI coach, shown on the plan page; when it's used up, the coach waits until the next month or a bigger plan.",
        "Subscriptions renew automatically at the end of each month or year until you cancel. Cancel any time from the app (Family's Pro screen, or Manage billing on Focus's plan page); your plan stays on until the end of the period you've paid for.",
        "When you switch Trevana Focus plans, the change applies right away and you're charged or credited the difference for the rest of the current period.",
        "Payments are handled by Stripe. If a payment fails, you'll be told by email, and paid features may pause until it's fixed.",
        "If we change a price, we'll email you at least 30 days before it applies to you, and you can cancel before then.",
        "Gift codes and promotional offers follow the terms shown with them, and have no cash value.",
      ],
    },
    {
      heading: "Refunds",
      paragraphs: [
        `If you're unhappy with a charge, email ${D.email} within 14 days of it and we'll refund it in full. After that, payments aren't refundable, but you can cancel at any time so you won't be charged again. This doesn't limit any refund rights you have by law.`,
      ],
    },
    {
      heading: "When a paid plan ends",
      paragraphs: [
        "Nothing is deleted: chores, history, balances, and earned progress stay, and the paid features come back if you subscribe again.",
        "In Trevana Focus, if you have more active goals than your plan covers (for example after a trial, or after moving to a smaller plan), your oldest goals keep going and the newest ones wait, paused, until your plan covers them again or you pause another goal. Their history and progress are kept.",
      ],
    },
    {
      heading: "Rewards and money",
      paragraphs: [
        "Trevana keeps a record of the points, money, and rewards a family sets up. It doesn't hold, send, or pay out real money; paying an allowance is up to the family.",
      ],
    },
    {
      heading: "Trevana Focus is not professional advice",
      paragraphs: [
        "Trevana Focus helps you plan and track your own goals. It isn't medical, nutritional, fitness, or financial advice. Talk to a doctor before starting a new diet or exercise plan, and to a qualified adviser about money. Use your own judgment, and stop anything that doesn't feel right.",
        "The coach is an AI. Its suggestions can be wrong or not right for you, even though we check them against safety limits. You decide what to start, and you can change or stop any goal or plan at any time.",
        "If you connect Trevana Focus to Claude, Claude is Anthropic's service, not ours, and what it says is covered by your agreement with them. Goals it starts in Focus still go through Focus's safety limits, and you're responsible for what you ask it to do with your account.",
      ],
    },
    {
      heading: "The service",
      paragraphs: [
        "We work to keep Trevana running and your information safe, and we keep improving it, so features may change. Sometimes it may be unavailable, for example during updates. If we ever shut down an app, we'll give you at least 30 days' notice and a way to get a copy of your information.",
      ],
    },
    {
      heading: "Ending your account",
      paragraphs: [
        `You can stop using Trevana at any time, and ask us to delete your account at ${D.email}. We may suspend or close an account that breaks these terms; if we close yours for any other reason, we'll refund any unused paid period.`,
      ],
    },
    {
      heading: "Disclaimers",
      paragraphs: [
        "Trevana is provided as it is and as available. To the extent the law allows, we don't make promises beyond those in these terms, for example that it will always be available or free of errors.",
      ],
    },
    {
      heading: "Limitation of liability",
      paragraphs: [
        "To the extent the law allows, we aren't liable for indirect or consequential losses, such as lost profits or data, and our total liability for any claim about Trevana is limited to the greater of what you paid us in the 12 months before the claim or $50. Some places don't allow these limits, so they may not apply to you.",
      ],
    },
    {
      heading: "Disputes",
      paragraphs: [
        `If something goes wrong, please contact us first at ${D.email}; most problems can be fixed quickly. These terms are governed by the laws of ${D.state}, United States, and disputes will be handled in its courts, unless the law where you live says otherwise.`,
      ],
    },
    {
      heading: "Changes to these terms",
      paragraphs: [
        "We may update these terms. We'll change the date at the top, and for important changes we'll email you before they take effect. If you keep using Trevana after that, the new terms apply.",
      ],
    },
    {
      heading: "Contact",
      paragraphs: [`${D.operator}, ${D.address}. Email: ${D.email}.`],
    },
  ],
};

/** The bracketed placeholders still in the documents (empty once LEGAL_DETAILS is filled in). */
export function unfilledDetails(): string[] {
  return Object.values(LEGAL_DETAILS).filter((value) => value.startsWith("["));
}
