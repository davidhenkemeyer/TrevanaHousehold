/**
 * End-to-end checks of the Trevana Team web app against the real API:
 *  1. An office manager signs up, creates a workspace, and creates a task
 *     with a checklist and a review step.
 *  2. They invite a colleague by email; the colleague opens the emailed link,
 *     creates an account, joins, and finishes the task; the manager approves.
 *  3. One login: with this app's saved session gone, the shared sign-in
 *     cookie still signs the person in.
 *
 * Needs the API on :3000 (development mode, for the email outbox) and the
 * exported Team app on :8082. The stack keeps earlier screens in the page,
 * hidden, so the helpers only match visible elements.
 */
import { type Locator, type Page, expect, test } from "@playwright/test";

const API = process.env.E2E_API_URL ?? "http://localhost:3000";

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `e2e/output/${name}.png`, fullPage: true });
const visible = (locator: Locator) => locator.filter({ visible: true }).first();
const text = (page: Page, value: string | RegExp, exact = false) =>
  visible(page.getByText(value, { exact }));
const field = (page: Page, label: string) => visible(page.getByLabel(label, { exact: true }));
const button = (page: Page, name: string | RegExp) =>
  visible(page.getByRole("button", { name, exact: typeof name === "string" }));
const tab = (page: Page, name: string) =>
  page
    .getByRole("tab", { name: new RegExp(`^${name}`) })
    .filter({ visible: true })
    .last();

async function signUp(page: Page, name: string, email: string) {
  await field(page, "Your name").fill(name);
  await field(page, "Work email").fill(email);
  await field(page, "Password (at least 8 characters)").fill("correct horse battery");
  await button(page, "Create account").click();
}

async function emailedLink(to: string): Promise<string> {
  const res = await fetch(`${API}/v1/dev/outbox?to=${encodeURIComponent(to)}`);
  const { messages } = (await res.json()) as { messages: { subject: string; text: string }[] };
  const invite = messages.findLast((m) => m.subject.includes("Trevana Team"));
  const url = invite?.text.match(/https?:\/\/\S+\/join\/\S+/)?.[0];
  if (!url) throw new Error(`No invitation emailed to ${to}`);
  return new URL(url).pathname;
}

test("an office manager sets up a workspace; a colleague joins and finishes reviewed work", async ({
  page,
  browser,
}) => {
  const stamp = Date.now();
  const manager = `e2e-team-${stamp}@example.com`;
  const colleague = `e2e-pat-${stamp}@example.com`;

  // Sign up and create the workspace.
  await page.goto("/");
  await expect(text(page, "The work your team does every week, done on time")).toBeVisible();
  await shot(page, "01-landing");
  await button(page, "Start free").click();
  await signUp(page, "Olivia", manager);
  await expect(text(page, "Welcome, Olivia", true)).toBeVisible();
  await field(page, "Workspace name").fill("Northwind Office");
  await shot(page, "02-welcome");
  await button(page, "Create workspace").click();
  await expect(text(page, "Hi Olivia!", true)).toBeVisible();
  await expect(text(page, "Getting started", true)).toBeVisible();
  await shot(page, "02b-getting-started");

  // Invite a colleague.
  await tab(page, "People").click();
  await field(page, "Email").fill(colleague);
  await button(page, "Send invitation").click();
  await expect(text(page, colleague, true)).toBeVisible();
  await shot(page, "03-people");

  // The colleague opens the emailed link in their own browser and joins.
  const other = await browser.newContext();
  const pat = await other.newPage();
  await pat.goto(await emailedLink(colleague));
  await expect(text(pat, "Join Northwind Office", true)).toBeVisible();
  await shot(pat, "04-join");
  await button(pat, "Create an account").click();
  await signUp(pat, "Pat", colleague);
  await button(pat, "Join Northwind Office").click();
  await expect(text(pat, "Hi Pat!", true)).toBeVisible();

  // The manager creates a task for Pat, reviewed by the manager.
  await page.reload();
  await tab(page, "Today").click();
  await button(page, "New task").click();
  await field(page, "Title").fill("Order printer paper");
  await button(page, "Pat").click();
  // The second "Olivia" is under Review (the first is under "Who's doing it").
  await page
    .getByRole("button", { name: "Olivia", exact: true })
    .filter({ visible: true })
    .nth(1)
    .click();
  await field(page, "Checklist (one step per line)").fill("Count what's left\nPlace the order");
  await field(page, "Estimate (like 2h or 90m)").fill("30m");
  await shot(page, "05-new-task");
  await button(page, "Create task").click();
  await expect(text(page, "Order printer paper", true)).toBeVisible();
  await expect(text(page, "On it: Pat", true)).toBeVisible();

  // Pat finds it on Today, ticks the checklist, logs time, and marks it done.
  await pat.reload();
  await expect(text(pat, "Due today", false).or(text(pat, "Coming up", false))).toBeVisible();
  await text(pat, "Order printer paper", true).click();
  await pat.getByRole("checkbox", { name: "Count what's left" }).filter({ visible: true }).click();
  await field(pat, "Add time (like 1h 30m)").fill("20m");
  await button(pat, "Log time").click();
  await expect(text(pat, "20m of 30m", true)).toBeVisible();
  await button(pat, "Mark done").click();
  await expect(text(pat, "IN REVIEW", true)).toBeVisible();
  await shot(pat, "06-task-in-review");

  // The manager sees it waiting for review and approves.
  await page.goto("/");
  await expect(text(page, /^Waiting for your review/)).toBeVisible();
  await shot(page, "07-today-review");
  await text(page, "Order printer paper", true).click();
  await button(page, "Approve").click();
  await expect(text(page, "DONE", true)).toBeVisible();
  await expect(text(page, /Pat marked it done/)).toBeVisible();
  await page.goto("/board");
  await expect(text(page, /^Done · 1/)).toBeVisible();
  await shot(page, "08-board");
  // Narrower windows: two by two on a tablet, one list on a phone.
  await page.setViewportSize({ width: 820, height: 900 });
  await shot(page, "08-board-tablet");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "08-board-phone");
  await expect(text(page, /^Done · 1/)).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });

  // One login: without this app's saved session, the shared cookie signs her in.
  await page.evaluate(() => localStorage.clear());
  await page.goto("/");
  await expect(text(page, "Hi Olivia!", true)).toBeVisible();
  await other.close();
});

test("a manager turns on Sprints, plans and starts one, and adds time off on Workload", async ({
  page,
}) => {
  const stamp = Date.now();
  // A new workspace starts on the Pro trial, so Sprints and Workload are on offer.
  await page.goto("/sign-in");
  await text(page, "New here? Start a free workspace").click();
  await signUp(page, "Olivia", `e2e-sprint-${stamp}@example.com`);
  await field(page, "Workspace name").fill("Sprint Office");
  await button(page, "Create workspace").click();
  await expect(text(page, "Hi Olivia!", true)).toBeVisible();

  // Settings: turn on Sprints for the first team.
  await tab(page, "Settings").click();
  const sprints = visible(page.getByRole("switch", { name: "General: Sprints" }));
  await sprints.click();
  await expect(sprints).toBeChecked();

  // An estimated task, then plan a sprint from the backlog and start it.
  await tab(page, "Board").click();
  await button(page, "New task").click();
  await field(page, "Title").fill("Draft the quarterly report");
  await button(page, "Olivia").click();
  await field(page, "Estimate (like 2h or 90m)").fill("6h");
  await button(page, "Create task").click();
  await expect(text(page, "On it: Olivia", true)).toBeVisible();
  await page.goto("/board");
  await button(page, "Backlog & sprints").click();
  await expect(text(page, /^Backlog · 1/)).toBeVisible();
  await button(page, "Plan the sprint").click();
  await button(page, /^Add to Sprint 1/).click();
  await expect(text(page, /^Backlog · 0/)).toBeVisible();
  await button(page, "Start sprint").click();
  await expect(text(page, "This sprint", true)).toBeVisible();
  await expect(text(page, /^6h planned/)).toBeVisible();
  await shot(page, "09-sprint");

  // The board can show just the sprint.
  await page.goto("/board");
  await expect(tab(page, "Sprint 1")).toBeVisible();

  // Workload: this week's hours, then a day off.
  await tab(page, "Workload").click();
  await expect(text(page, "This week", true)).toBeVisible();
  await button(page, "Add time off").click();
  await page
    .getByRole("button", { name: "Add time off", exact: true })
    .filter({ visible: true })
    .last()
    .click();
  await expect(button(page, /^Remove time off for Olivia/)).toBeVisible();
  await shot(page, "10-workload");
});

async function resetLink(to: string): Promise<string> {
  const res = await fetch(`${API}/v1/dev/outbox?to=${encodeURIComponent(to)}`);
  const { messages } = (await res.json()) as { messages: { subject: string; text: string }[] };
  const reset = messages.findLast((m) => m.subject === "Reset your Trevana password");
  if (!reset?.text.includes("in Trevana Team")) throw new Error(`No Team reset email to ${to}`);
  const url = reset.text.match(/https?:\/\/\S+\/go\/\S+/)?.[0];
  if (!url) throw new Error(`No link in the reset email to ${to}`);
  return new URL(url).pathname;
}

test("forgot your password: a Team reset email opens Team's Change password", async ({ page }) => {
  const email = `e2e-reset-${Date.now()}@example.com`;
  await page.goto("/sign-up");
  await signUp(page, "Riley", email);
  await expect(text(page, "Welcome, Riley", true)).toBeVisible();
  await page.evaluate(() => localStorage.clear());
  await page.context().clearCookies();

  await page.goto("/sign-in");
  await text(page, "Forgot your password?", true).click();
  // Wait for the new screen: until then the sign-in screen's Email field is the visible one.
  await expect(text(page, /^Enter your work email/)).toBeVisible();
  await expect(text(page, "Password", true)).toBeHidden();
  await field(page, "Email").fill(email);
  await shot(page, "09-forgot-password");
  await button(page, "Email me a reset link").click();
  await expect(text(page, "Check your email", true)).toBeVisible();

  await page.goto(await resetLink(email));
  await expect(text(page, "Change password", true)).toBeVisible();
  await expect(text(page, /You signed in from an emailed link/)).toBeVisible();
  await field(page, "New password (at least 8 characters)").fill("a brand new password");
  await shot(page, "10-change-password");
  await button(page, "Change password").click();
  await expect(text(page, "Password changed", true)).toBeVisible();

  // The new password signs in.
  await page.evaluate(() => localStorage.clear());
  await page.context().clearCookies();
  await page.goto("/sign-in");
  await field(page, "Email").fill(email);
  await field(page, "Password").fill("a brand new password");
  await button(page, "Sign in").click();
  await expect(text(page, "Welcome, Riley", true)).toBeVisible();
});
