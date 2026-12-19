/**
 * Screenshots of the real apps for the marketing videos.
 *
 * Sets up three example accounts on the LOCAL development API (a family, an
 * office team, and a Focus user), uses them a little so the screens have
 * something to show, then screenshots the real web apps in Edge at phone
 * size (and the Team board at laptop size). Output: shots/<app>-*.png.
 *
 * Needs the API on :3000 (development) and the exported web apps served on
 * :8081 (Family), :8082 (Team), and :8083 (Focus). Never point it at
 * production: it creates accounts.
 *
 *   node marketing/videos/capture.mjs [family|team|focus ...]
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Playwright is a dev dependency of the web apps, not of this folder.
const require = createRequire(new URL("../../apps/focus-web/package.json", import.meta.url));
const { chromium } = require("@playwright/test");

const here = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(here, "shots");
mkdirSync(SHOTS, { recursive: true });

const API = process.env.API_URL ?? "http://localhost:3000";
if (!/localhost|127\.0\.0\.1/.test(API))
  throw new Error("capture.mjs only runs against a local API");
const URLS = {
  family: "http://localhost:8081",
  team: "http://localhost:8082",
  focus: "http://localhost:8083",
};
const PASSWORD = "video-demo-password";
const STAMP = Date.now().toString(36);
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const email = (name) => `video-${STAMP}-${name.toLowerCase()}@example.com`;

/** Today (or `offset` days from it) in the local time zone, as YYYY-MM-DD. */
function day(offset = 0) {
  const d = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(d);
}

async function call(token, method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

async function signup(name) {
  const res = await call(null, "POST", "/v1/auth/signup", {
    email: email(name),
    password: PASSWORD,
    displayName: name,
  });
  // Confirm the address the way a person would: redeem the emailed link (dev outbox).
  const { messages } = await call(
    null,
    "GET",
    `/v1/dev/outbox?to=${encodeURIComponent(email(name))}`,
  );
  const link = messages.find((m) => m.link)?.link;
  if (link) await call(null, "POST", "/v1/auth/link", { token: link.split("/").pop() });
  return { token: res.tokens.accessToken, user: res.user, email: email(name) };
}

// ---------------------------------------------------------------- browser

let browser;
async function phone(baseURL, scale = 2) {
  browser ??= await chromium.launch({ channel: "msedge" });
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: scale,
  });
  return context.newPage();
}

const visible = (locator) => locator.filter({ visible: true }).first();
const text = (page, value, exact = false) => visible(page.getByText(value, { exact }));
const button = (page, name) =>
  visible(page.getByRole("button", { name, exact: typeof name === "string" }));
const tab = (page, name) =>
  page
    .getByRole("tab", { name: new RegExp(`\\b${name}\\b`) })
    .filter({ visible: true })
    .last();

async function shot(page, name) {
  await page.waitForTimeout(900); // fonts, images, and entrance animations settle
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
  console.log(`  shots/${name}.png`);
}

async function signIn(page, who) {
  await page.goto("/");
  await visible(page.getByLabel("Email", { exact: true })).fill(who.email);
  await visible(page.getByLabel(/^Password/)).fill(PASSWORD);
  await button(page, "Sign in").click();
}

// ---------------------------------------------------------------- Family

async function family() {
  console.log("Family");
  const mom = await signup("Maria");
  const t = mom.token;
  const created = await call(t, "POST", "/v1/families", { name: "The Parkers", timeZone: ZONE });
  const fid = created.family.id;
  const f = (p = "") => `/v1/families/${fid}${p}`;

  const emma = await call(t, "POST", f("/children"), {
    displayName: "Emma",
    ageGroup: "TWEEN",
    avatarColor: "#DB2777",
  });
  const leo = await call(t, "POST", f("/children"), {
    displayName: "Leo",
    ageGroup: "KID",
    avatarColor: "#16A34A",
  });
  const mia = await call(t, "POST", f("/children"), {
    displayName: "Mia",
    ageGroup: "LITTLE",
    avatarColor: "#9333EA",
  });

  const starter = await call(t, "GET", f("/starter-chores"));
  // The suggested starter chores, as the setup screen offers them.
  const templates = starter.rooms
    .flatMap((r) => r.chores)
    .filter((c) => c.suggested && !c.added)
    .map((c) => c.id);
  await call(t, "POST", f("/starter-chores"), { templateIds: templates });

  await call(t, "POST", f("/reward-items"), { name: "Pick the movie", cost: 40 });
  await call(t, "POST", f("/reward-items"), { name: "30 min extra screen time", cost: 25 });
  await call(t, "POST", f("/reward-items"), { name: "Breakfast in bed", cost: 80 });
  await call(t, "POST", f("/goal"), { name: "Pizza and movie night", targetXp: 300 });

  // The kids do some of today's chores; Mom approves a few, the rest wait for review.
  // Leo does all of his (and Mom approves them); Mia does hers and they wait for
  // review; Emma does one and leaves two for her own screen.
  const approveNow = [];
  for (const [kid, leave] of [
    [leo, 0],
    [mia, 0],
    [emma, 2],
  ]) {
    const session = await call(t, "POST", f(`/members/${kid.id}/session`), {});
    const kt = session.tokens.accessToken;
    const agenda = await call(kt, "GET", f(`/agenda?date=${day()}&memberId=${kid.id}`));
    const mine = agenda.items.filter((i) => i.availableActions.includes("complete"));
    for (const item of mine.slice(0, Math.max(0, mine.length - leave))) {
      const detail = await call(kt, "GET", f(`/instances/${item.id}`));
      const checklist = (detail.checklist ?? detail.instance?.checklist ?? []).map((c) => ({
        itemId: c.id,
        checked: true,
      }));
      const sent = await call(kt, "POST", f(`/instances/${item.id}/submissions`), {
        checklist,
        photoUploadIds: [],
      });
      if (kid === leo) approveNow.push(item.id);
    }
  }
  const queue = await call(t, "GET", f("/review-queue"));
  const leos = queue.items.filter((i) => approveNow.includes(i.instance.id));
  console.log(`  ${queue.items.length} submitted; approving Leo's ${leos.length}`);
  for (const i of leos) {
    await call(t, "POST", f(`/submissions/${i.submission.id}/review`), { action: "APPROVE" });
  }

  const page = await phone(URLS.family);
  await signIn(page, mom);
  await text(page, /Hi Maria!/).waitFor();
  await shot(page, "family-today-parent");
  await tab(page, "Review").click();
  await page.waitForTimeout(500);
  await shot(page, "family-review");
  await tab(page, "Chores").click();
  await page.waitForTimeout(500);
  await shot(page, "family-chores");
  await tab(page, "Family").click();
  await page.waitForTimeout(500);
  await shot(page, "family-family");

  // Emma's own view: switch to her (a parent switches to a kid freely).
  await page.goto("/who");
  await text(page, "Emma", true).click();
  await text(page, /Hi Emma!/).waitFor();
  await shot(page, "family-today-kid");
  const done = page.getByRole("button", { name: /^Done/ }).filter({ visible: true });
  if ((await done.count()) > 0) {
    await done.first().click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(SHOTS, "family-celebration.png") });
    console.log("  shots/family-celebration.png");
  }
  // Leo's progress: his chores were approved, so he has XP and a badge.
  await page.goto("/who");
  await text(page, "Leo", true).click();
  await text(page, /Hi Leo!/).waitFor();
  await page.goto("/rewards");
  await shot(page, "family-progress-kid");
  await page.context().close();
}

// ---------------------------------------------------------------- Team

async function team() {
  console.log("Team");
  const priya = await signup("Priya");
  const t = priya.token;
  let ws = await call(t, "POST", "/v1/team/workspaces", {
    name: "Northwind Office",
    timeZone: ZONE,
  });
  const wid = ws.workspace.id;
  const w = (p = "") => `/v1/team/workspaces/${wid}${p}`;

  const people = {};
  for (const name of ["Sam", "Alex", "Jordan"]) {
    const who = await signup(name);
    const invite = await call(t, "POST", w("/invites"), { email: who.email });
    const token = invite.url.split("/").pop();
    await call(who.token, "POST", "/v1/team/invites/accept", { token });
    people[name] = who;
  }
  ws = await call(t, "GET", w());
  const teamId = ws.teams[0].id;
  await call(t, "PATCH", w(`/teams/${teamId}`), { name: "Operations" });
  const member = (userName) =>
    ws.members.find((m) => m.displayName === userName || m.name === userName)?.id;
  const ids = {
    Priya: member("Priya"),
    Sam: member("Sam"),
    Alex: member("Alex"),
    Jordan: member("Jordan"),
  };
  const tokens = {
    Priya: t,
    Sam: people.Sam.token,
    Alex: people.Alex.token,
    Jordan: people.Jordan.token,
  };

  const due = (days, hour = 17) => {
    const d = new Date(Date.now() + days * 86_400_000);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  // [title, assignee, estimate minutes, due in days, what happens]
  const plan = [
    ["Send the monthly invoices", "Sam", 90, 0, "review"],
    ["Order printer paper and toner", "Alex", 20, 1, "done"],
    ["Book the conference room for Q1 planning", "Jordan", 15, 2, "progress"],
    ["Update the onboarding checklist", "Alex", 60, 3, "progress"],
    ["Renew the software licenses", "Sam", 45, 4, "open"],
    ["Prepare the board meeting pack", "Priya", 180, 5, "open"],
    ["Fix the badge reader at the side door", "Jordan", 30, 1, "review"],
    ["Plan the team lunch", "Alex", 30, 6, "open"],
    ["Reconcile the expense reports", "Sam", 120, 2, "progress"],
    ["Archive last year's contracts", "Jordan", 60, 7, "done"],
  ];
  let showcaseTask;
  for (const [title, who, estimate, days, fate] of plan) {
    let task = await call(t, "POST", w("/tasks"), {
      teamId,
      title,
      dueAt: due(days),
      assigneeIds: [ids[who]],
      reviewerId: who === "Priya" ? null : ids.Priya,
      estimateMinutes: estimate,
    });
    const id = task.id ?? task.task?.id;
    if (title.startsWith("Send the monthly invoices")) showcaseTask = id;
    const act = async (token, action) => call(token, "POST", w(`/tasks/${id}/actions`), { action });
    if (fate === "open") continue;
    await act(tokens[who], "start");
    await call(tokens[who], "POST", w(`/tasks/${id}/time`), {
      minutes: Math.round(estimate * (fate === "progress" ? 0.5 : 0.9)),
    }).catch((e) => console.log(`  (time not logged: ${e.message.slice(0, 120)})`));
    if (fate === "progress") continue;
    await act(tokens[who], "complete");
    if (fate === "done") await act(t, "approve");
  }

  // Laptop-size board, then the phone screens.
  browser ??= await chromium.launch({ channel: "msedge" });
  const wide = await browser.newContext({
    baseURL: URLS.team,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1.5,
  });
  let page = await wide.newPage();
  await signIn(page, priya);
  await tab(page, "Board").click();
  await text(page, "Send the monthly invoices", true).waitFor();
  await shot(page, "team-board-wide");
  await wide.close();

  page = await phone(URLS.team);
  await signIn(page, priya);
  await tab(page, "Today")
    .click()
    .catch(() => {});
  await page.waitForTimeout(800);
  await shot(page, "team-today");
  await tab(page, "Board").click();
  await page.waitForTimeout(800);
  await shot(page, "team-board-phone");
  await page.goto(`/task/${showcaseTask}`);
  await text(page, "Send the monthly invoices", true).waitFor();
  await shot(page, "team-task");
  await page.context().close();
}

// ---------------------------------------------------------------- Focus

async function focus() {
  console.log("Focus");
  const me = await signup("Jordan");
  const t = me.token;
  await call(t, "PATCH", "/v1/focus/profile", { ageConfirmed: true, timeZone: ZONE });
  const { templates } = await call(t, "GET", "/v1/focus/templates");
  const pick = (re) => templates.find((x) => re.test(x.title));

  // Goals started a week ago, so there's a week of history to show.
  const start = day(-6);
  const goals = [];
  for (const tpl of [pick(/work out/i), pick(/lose|weight/i), pick(/read/i)].filter(Boolean)) {
    const body = {
      templateId: tpl.id,
      title: tpl.title,
      shape: tpl.shape,
      unit: tpl.unit,
      startValue: tpl.startValue ?? (tpl.shape === "REACH" ? 200 : null),
      targetValue:
        tpl.targetIsChange && tpl.startValue !== null
          ? tpl.startValue + tpl.targetValue
          : tpl.targetIsChange
            ? 200 + tpl.targetValue
            : tpl.targetValue,
      startDate: start,
      endDate: tpl.endDate,
      // No planItems: with a template, the goal starts with the template's plan.
    };
    try {
      goals.push(await call(t, "POST", "/v1/focus/goals", body));
    } catch (e) {
      // Some templates may not take an earlier start: start them today instead.
      console.log(`  (${tpl.title}: ${e.message.slice(0, 140)})`);
      goals.push(await call(t, "POST", "/v1/focus/goals", { ...body, startDate: day() }));
    }
  }

  // A week of check-ins (most days), and weigh-ins trending down.
  for (let back = 6; back >= 0; back--) {
    const date = day(-back);
    const today = await call(t, "GET", `/v1/focus/today?date=${date}`).catch(() => null);
    const items = today?.goals?.flatMap((g) => g.items ?? []) ?? [];
    for (const item of items) {
      if (back === 4 && !item.isKey) continue; // a real week isn't perfect
      if (back === 0 && item.isKey) continue; // today: the key step is still to do
      await call(t, "POST", "/v1/focus/check-ins", { planItemId: item.planItemId, date }).catch(
        () => {},
      );
    }
  }
  const weight = goals.find((g) => /lose|weight/i.test(g.title ?? g.goal?.title ?? ""));
  if (weight) {
    const id = weight.id ?? weight.goal?.id;
    const startValue = weight.startValue ?? weight.goal?.startValue ?? 200;
    for (let back = 6; back >= 0; back -= 2) {
      await call(t, "POST", `/v1/focus/goals/${id}/entries`, {
        date: day(-back),
        value: Math.round((startValue - (6 - back) * 0.3) * 10) / 10,
      }).catch((e) => console.log(`  (entry: ${e.message.slice(0, 120)})`));
    }
  }

  const page = await phone(URLS.focus);
  await signIn(page, me);
  await text(page, /Hi Jordan!/).waitFor();
  await shot(page, "focus-today");
  await tab(page, "Goals").click();
  await page.waitForTimeout(800);
  await shot(page, "focus-goals");
  const first = goals[0];
  if (first) {
    await page.goto(`/goal/${first.id ?? first.goal?.id}`);
    await page.waitForTimeout(1200);
    await shot(page, "focus-goal");
  }
  if (weight) {
    await page.goto(`/goal/${weight.id ?? weight.goal?.id}`);
    await page.waitForTimeout(1200);
    await shot(page, "focus-goal-weight");
  }
  await page.goto("/goal/new");
  await visible(page.getByLabel("What do you want to work toward?")).fill(
    "Run a 5K by spring. I can train before work, 3 mornings a week.",
  );
  await shot(page, "focus-new-goal");
  await page.context().close();
}

// ----------------------------------------------------------------

const wanted = process.argv.slice(2);
const all = { family, team, focus };
try {
  for (const name of wanted.length ? wanted : Object.keys(all)) await all[name]();
} finally {
  await browser?.close();
}
