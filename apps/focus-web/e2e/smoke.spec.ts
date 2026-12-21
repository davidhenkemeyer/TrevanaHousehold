/**
 * End-to-end check of the Trevana Focus web app against the real API: someone
 * signs up, confirms they're 18 or older, starts "Work out 3 times a week"
 * from the examples, does today's workout (checking it off on a workout day,
 * logging one on other days), and sees the pace move from 0 to 1. (The first
 * week's target is prorated to the days left in it, so it depends on the day.)
 *
 * Needs the API on :3000 and the exported Focus app on :8083. The stack keeps
 * earlier screens in the page, hidden, so the helpers only match visible
 * elements.
 */
import { type Locator, type Page, expect, test } from "@playwright/test";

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

test("someone starts a workout goal and does today's workout", async ({ page }) => {
  const email = `e2e-focus-${Date.now()}@example.com`;

  // Sign up.
  await page.goto("/");
  await expect(text(page, "Goals with a plan that fits your week")).toBeVisible();
  await shot(page, "01-landing");
  await button(page, "Start free").click();
  await field(page, "Your name").fill("Jordan");
  await field(page, "Email").fill(email);
  await field(page, "Password (at least 8 characters)").fill("correct horse battery");
  await button(page, "Create account").click();

  // Adults only: the start button waits for the 18+ box.
  await expect(text(page, "Welcome, Jordan", true)).toBeVisible();
  await visible(page.getByRole("checkbox", { name: "I'm 18 or older" })).click();
  await shot(page, "02-welcome");
  await button(page, "Start my first goal").click();

  // Pick the workout example and start it as it comes.
  await text(page, "Work out 3 times a week for the next 8 weeks", true).click();
  await expect(text(page, "Your goal", true)).toBeVisible();
  await shot(page, "03-new-goal");
  await button(page, "Start this goal").click();

  // The goal page: nothing done yet this week.
  await expect(text(page, /Progress/)).toBeVisible();
  await expect(text(page, /0 of \d this week/)).toBeVisible();
  const goalUrl = page.url();
  await shot(page, "04-goal");

  // Back to the tabs, then Today: check the workout off if today is a workout
  // day, otherwise log one.
  await button(page, "Back").click();
  await tab(page, "Today").click();
  await expect(text(page, /Hi Jordan!/)).toBeVisible();
  const workout = page.getByRole("checkbox", { name: /^Work out/ }).filter({ visible: true });
  if ((await workout.count()) > 0) {
    await workout.first().click();
    await expect(workout.first()).toBeChecked();
  } else {
    await button(page, "Log a workout").click();
    await button(page, "Log one for today").click();
    await expect(text(page, /1 of \d this week/)).toBeVisible();
    await button(page, "Back").click();
  }

  // The pace moved.
  await expect(text(page, /1 of \d this week/)).toBeVisible();
  await shot(page, "05-today");

  // The goal shows on the Goals tab too.
  await tab(page, "Goals").click();
  await expect(text(page, /1 of \d this week/)).toBeVisible();
  await shot(page, "06-goals");

  // A one-time step: added on the goal, on Today until it's checked off.
  await page.goto(goalUrl);
  await button(page, "Add a step").click();
  await field(page, "Step").fill("Buy lifting gloves");
  await button(page, "Once").click();
  await button(page, "1 week").click();
  await button(page, "Add step").click();
  await expect(text(page, /^Once, by /)).toBeVisible();
  await shot(page, "07-one-time-step");
  await page.goto("/");
  const gloves = visible(page.getByRole("checkbox", { name: /^Buy lifting gloves · by / }));
  await gloves.click();
  // Done: the due date drops from the label.
  await expect(
    visible(page.getByRole("checkbox", { name: "Buy lifting gloves", exact: true })),
  ).toBeChecked();
  await shot(page, "08-one-time-step-done");
});

test("someone connects Focus to Claude from the consent screen", async ({ page, request }) => {
  const email = `e2e-connect-${Date.now()}@example.com`;
  const api = "http://localhost:3000";

  // An account that has started Focus.
  const signup = await request.post(`${api}/v1/auth/signup`, {
    data: { email, password: "correct horse battery", displayName: "Riley" },
  });
  const { tokens } = (await signup.json()) as { tokens: { accessToken: string } };
  await request.patch(`${api}/v1/focus/profile`, {
    headers: { authorization: `Bearer ${tokens.accessToken}` },
    data: { timeZone: "America/Chicago", ageConfirmed: true },
  });

  // Claude registers itself (here a loopback client, like Claude Code) and starts connecting.
  const callback = "http://127.0.0.1:9/callback";
  const registered = await request.post(`${api}/oauth/register`, {
    data: { client_name: "Claude", redirect_uris: [callback] },
  });
  const { client_id } = (await registered.json()) as { client_id: string };
  const query = new URLSearchParams({
    response_type: "code",
    client_id,
    redirect_uri: callback,
    code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    code_challenge_method: "S256",
    state: "e2e",
  });

  // Signed out, the consent screen asks to sign in, then comes back.
  await page.goto(`${api}/oauth/authorize?${query}`);
  await expect(text(page, "Sign in with your Trevana account to continue.")).toBeVisible();
  await button(page, "Sign in").click();
  await field(page, "Email").fill(email);
  await field(page, "Password").fill("correct horse battery");
  await button(page, "Sign in").click();

  await expect(text(page, "Connect Claude to Trevana Focus?")).toBeVisible();
  await expect(text(page, /Claude \(127\.0\.0\.1:9\)/)).toBeVisible();
  await shot(page, "07-connect-claude");

  // Allowing sends the browser back to Claude with a code.
  const back = page.waitForRequest((r) => r.url().startsWith(callback));
  await button(page, "Allow").click();
  const url = new URL((await back).url());
  expect(url.searchParams.get("code")).toBeTruthy();
  expect(url.searchParams.get("state")).toBe("e2e");
});
