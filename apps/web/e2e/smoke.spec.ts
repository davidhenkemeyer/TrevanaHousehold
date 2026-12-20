/**
 * End-to-end checks of the web app against the real API:
 *  1. Setup and the kid's side: a parent signs up, creates the family, adds a
 *     kid, hands the device over, and the kid completes a chore with a partial
 *     checklist (that chore comes from the API, to keep this test about setup).
 *  2. Parent tools: the chore editor, the week view and daily time, PIN
 *     switching, and review (send back with a note, then approve by swiping).
 *
 * On the web, the navigation stack keeps earlier screens in the page, hidden.
 * The helpers below therefore only match elements that are actually visible.
 */
import { type Locator, type Page, expect, test } from "@playwright/test";

const API = process.env.E2E_API_URL ?? "http://localhost:3000";

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `e2e/output/${name}.png`, fullPage: true });

const visible = (locator: Locator) => locator.filter({ visible: true }).first();
const text = (page: Page, value: string | RegExp, exact = false) =>
  visible(page.getByText(value, { exact }));
const field = (page: Page, label: string) => visible(page.getByLabel(label, { exact: true }));
const button = (page: Page, name: string) =>
  visible(page.getByRole("button", { name, exact: true }));

async function api<T>(
  path: string,
  init: { method?: string; token?: string; body?: unknown } = {},
): Promise<T> {
  const res = await fetch(API + path, {
    method: init.method ?? "GET",
    headers: {
      ...(init.body !== undefined && { "content-type": "application/json" }),
      ...(init.token && { authorization: `Bearer ${init.token}` }),
    },
    ...(init.body !== undefined && { body: JSON.stringify(init.body) }),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

test("parent sets up the family; kid completes a chore on the shared device", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;
  const password = "correct horse battery";

  // Sign-in screen, then sign up.
  await page.goto("/");
  await expect(text(page, "Chores that get done, without the nagging")).toBeVisible();
  await shot(page, "01-landing");
  await button(page, "Start free").click();
  await field(page, "Your name").fill("Mom");
  await field(page, "Email").fill(email);
  await field(page, "Password (at least 8 characters)").fill(password);
  await button(page, "Create account").click();

  // Setup, step 1: create the family.
  await expect(text(page, "Let's set up your family. It takes about two minutes.")).toBeVisible();
  await field(page, "Family name").fill("The Testers");
  await shot(page, "02-onboarding");
  await button(page, "Create family").click();

  // Step 2: add Billy. Then skip the starter chores (this test makes its own) and rewards.
  await expect(text(page, "Add your first kid", true)).toBeVisible();
  await field(page, "Name").fill("Billy");
  await button(page, "Add kid").click();
  await expect(text(page, "Billy", true)).toBeVisible();
  await shot(page, "03-family");
  await button(page, "Next").click();
  await expect(text(page, "Which rooms?", true)).toBeVisible();
  await button(page, "Skip").click();
  await expect(text(page, "What do chores earn?", true)).toBeVisible();
  await button(page, "Skip").click();
  await expect(text(page, "You're all set", true)).toBeVisible();
  await button(page, "Invite the other parent").click();

  // Create Billy's chore through the API (the chore editor is Step 6).
  const { tokens } = await api<{ tokens: { accessToken: string } }>("/v1/auth/login", {
    method: "POST",
    body: { email, password },
  });
  const me = await api<{ memberships: { familyId: string }[] }>("/v1/me", {
    token: tokens.accessToken,
  });
  const familyId = me.memberships[0]!.familyId;
  const family = await api<{ members: { id: string; displayName: string }[] }>(
    `/v1/families/${familyId}`,
    { token: tokens.accessToken },
  );
  const billyId = family.members.find((m) => m.displayName === "Billy")!.id;
  const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local
  await api(`/v1/families/${familyId}/chores`, {
    method: "POST",
    token: tokens.accessToken,
    body: {
      name: "Clean your room",
      cue: "After school",
      effortMinutes: 20,
      recurrence: { freq: "DAILY", startDate: today },
      deadlineMinutes: 24 * 60,
      assignMode: "FIXED",
      eligibleMembershipIds: [billyId],
      checklist: ["Clothes in the hamper", "Make the bed", "Toys on the shelf"],
    },
  });

  // Hand the device to Billy (a parent needs no PIN for that).
  await button(page, "Hand this device to someone").click();
  await expect(text(page, "Who's using this?")).toBeVisible();
  await shot(page, "04-who");
  await button(page, "Billy").click();

  // Billy's Today view.
  await expect(text(page, "Hi Billy!")).toBeVisible();
  await expect(text(page, "Clean your room", true)).toBeVisible();
  await expect(text(page, "When: After school")).toBeVisible();
  await shot(page, "05-today");

  // Complete with 2 of 3 steps.
  await button(page, "Done ✓").click();
  await visible(page.getByRole("checkbox", { name: "Clothes in the hamper" })).click();
  await visible(page.getByRole("checkbox", { name: "Make the bed" })).click();
  await shot(page, "06-checklist");
  await button(page, "Done (2/3)").click();

  await expect(text(page, /Waiting for review · 1/)).toBeVisible();
  await page.waitForTimeout(600); // mid-celebration
  await shot(page, "07-celebration");

  // Detail screen shows the attempt.
  await button(page, "Open Clean your room").click();
  await expect(text(page, "2/3 STEPS")).toBeVisible();
  await shot(page, "08-detail");
});

test("parent creates a chore, balances time, and reviews the kid's work", async ({ page }) => {
  const email = `e2e-parent-${Date.now()}@example.com`;
  const password = "correct horse battery";
  const tab = (name: string) => visible(page.getByRole("tab", { name: new RegExp(name) }));
  const enterPin = async (pin: string) => {
    for (const digit of pin) await button(page, digit).click();
    await button(page, "Done").click();
  };
  const switchTo = async (name: string, pin?: string) => {
    await tab("Me").click();
    await button(page, "Switch person").click();
    await expect(text(page, "Who's using this?")).toBeVisible();
    await button(page, name).click();
    if (pin !== undefined) await enterPin(pin);
  };

  // Account, family, Billy, and Mom's quick-switch PIN via the API (the first test covers those screens).
  const { tokens } = await api<{ tokens: { accessToken: string } }>("/v1/auth/signup", {
    method: "POST",
    body: { email, password, displayName: "Mom" },
  });
  const token = tokens.accessToken;
  const created = await api<{ family: { id: string }; members: { id: string }[] }>("/v1/families", {
    method: "POST",
    token,
    body: { name: "The Editors", timeZone: "America/Chicago" },
  });
  const familyId = created.family.id;
  await api(`/v1/families/${familyId}/children`, {
    method: "POST",
    token,
    body: { displayName: "Billy" },
  });
  await api(`/v1/families/${familyId}/members/${created.members[0]!.id}`, {
    method: "PATCH",
    token,
    body: { pin: "4321" },
  });

  await page.goto("/sign-in");
  await field(page, "Email").fill(email);
  await field(page, "Password").fill(password);
  await button(page, "Sign in").click();
  await expect(tab("Review")).toBeVisible();

  // Chore editor: daily, 30 minutes, always Billy, two steps, OK to batch approve.
  await tab("Chores").click();
  await expect(text(page, "No chores yet")).toBeVisible();
  await button(page, "New chore").click();
  await field(page, "Name").fill("Feed the dog");
  await button(page, "After dinner").click();
  await button(page, "30 min").click();
  await button(page, "Always the same").click();
  await button(page, "Billy").click();
  await button(page, "Add a step").click();
  await field(page, "Step 1").fill("One scoop of food");
  await button(page, "Add a step").click();
  await field(page, "Step 2").fill("Fresh water");
  await button(page, "OK to batch").click();
  await expect(text(page, "Every day", true)).toBeVisible();
  await shot(page, "10-editor");
  await button(page, "Add chore").click();

  await expect(text(page, "Feed the dog", true)).toBeVisible();
  await expect(text(page, /Billy · After dinner/)).toBeVisible();
  await shot(page, "11-chores");

  // Week view: 30 minutes a day is more than a kid's default 20 on school days.
  await visible(page.getByRole("tab", { name: "Week", exact: true })).click();
  await expect(text(page, /more chores than time/)).toBeVisible();
  await shot(page, "12-week-over");

  // Give Billy more time ("Teen": 30 on weekdays, 60 on weekends); the week view clears up.
  await tab("Family").click();
  await button(page, "Daily time for Billy").click();
  await visible(page.getByRole("button", { name: /^Teen:/ })).click();
  await expect(text(page, "4 h 30 min a week")).toBeVisible();
  await shot(page, "13-capacity");
  await button(page, "Save").click();
  await tab("Chores").click();
  await visible(page.getByRole("tab", { name: "Week", exact: true })).click();
  await expect(text(page, "Everyone has enough time for their chores this week.")).toBeVisible();

  // Billy does it, skipping a step.
  await switchTo("Billy");
  await expect(text(page, "Hi Billy!")).toBeVisible();
  await button(page, "Done ✓").click();
  await visible(page.getByRole("checkbox", { name: "One scoop of food" })).click();
  await button(page, "Done (1/2)").click();
  await expect(text(page, /Waiting for review · 1/)).toBeVisible();

  // Mom takes the device back with her PIN and sends it back with a note.
  await switchTo("Mom", "4321");
  await tab("Review").click();
  await expect(text(page, "1 waiting for you")).toBeVisible();
  await expect(text(page, "Not checked: Fresh water")).toBeVisible();
  await shot(page, "14-review");
  await button(page, "Needs work").click();
  await field(page, "Note (optional)").fill("The water bowl is still empty");
  await shot(page, "15-needs-work");
  await button(page, "Send back").click();
  await expect(text(page, "All caught up!")).toBeVisible();

  // Billy sees the note, finishes, and sends it again.
  await switchTo("Billy");
  await expect(text(page, "The water bowl is still empty")).toBeVisible();
  await shot(page, "16-rework");
  await button(page, "Done ✓").click();
  await visible(page.getByRole("checkbox", { name: "One scoop of food" })).click();
  await visible(page.getByRole("checkbox", { name: "Fresh water" })).click();
  await button(page, "All done! ✓").click();
  await expect(text(page, /Waiting for review · 1/)).toBeVisible();

  // Mom approves it with a swipe to the right.
  await switchTo("Mom", "4321");
  await tab("Review").click();
  // The review card itself (Today, mounted behind this tab, also says "Feed the dog").
  const card = visible(page.getByRole("button", { name: "Feed the dog by Billy, details" }));
  await expect(card).toBeVisible();
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 260, box.y + box.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(text(page, "All caught up!")).toBeVisible();
  await shot(page, "17-approved");
});

/** A small solid-color PNG standing in for a camera photo (64 × 48, amber). */
function testPhoto(): Buffer {
  // Minimal PNG encoder: one IDAT with uncompressed (stored) deflate blocks.
  const width = 64;
  const height = 48;
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0)]);
  for (let x = 0; x < width; x++) row.set([0xd9, 0x77, 0x06], 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  // zlib header, one stored block, adler32.
  let a = 1;
  let b = 0;
  for (const byte of raw) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  const len = Buffer.alloc(4);
  len.writeUInt16LE(raw.length, 0);
  len.writeUInt16LE(~raw.length & 0xffff, 2);
  const adler = Buffer.alloc(4);
  adler.writeUInt32BE(((b << 16) | a) >>> 0, 0);
  const idat = Buffer.concat([Buffer.from([0x78, 0x01, 0x01]), len, raw, adler]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("photo proof: reference photo, required photo, and pins on review", async ({ page }) => {
  const email = `e2e-photos-${Date.now()}@example.com`;
  const password = "correct horse battery";
  const tab = (name: string) => visible(page.getByRole("tab", { name: new RegExp(name) }));
  const switchTo = async (name: string, pin?: string) => {
    await tab("Me").click();
    await button(page, "Switch person").click();
    await button(page, name).click();
    if (pin !== undefined) {
      for (const digit of pin) await button(page, digit).click();
      await button(page, "Done").click();
    }
  };
  const attachPhoto = async (buttonName: string) => {
    const chooser = page.waitForEvent("filechooser");
    await button(page, buttonName).click();
    await (
      await chooser
    ).setFiles({ name: "photo.png", mimeType: "image/png", buffer: testPhoto() });
    // The thumbnail appears at once; wait until its upload has finished.
    await expect(visible(page.getByRole("button", { name: "Remove photo" }))).toBeVisible();
    await expect(
      page.getByText("Uploading", { exact: true }).filter({ visible: true }),
    ).toHaveCount(0, { timeout: 15_000 });
  };

  const { tokens } = await api<{ tokens: { accessToken: string } }>("/v1/auth/signup", {
    method: "POST",
    body: { email, password, displayName: "Mom" },
  });
  const token = tokens.accessToken;
  const created = await api<{ family: { id: string }; members: { id: string }[] }>("/v1/families", {
    method: "POST",
    token,
    body: { name: "The Photographers", timeZone: "America/Chicago" },
  });
  const familyId = created.family.id;
  await api(`/v1/families/${familyId}/children`, {
    method: "POST",
    token,
    body: { displayName: "Billy" },
  });
  await api(`/v1/families/${familyId}/members/${created.members[0]!.id}`, {
    method: "PATCH",
    token,
    body: { pin: "4321" },
  });

  await page.goto("/sign-in");
  await field(page, "Email").fill(email);
  await field(page, "Password").fill(password);
  await button(page, "Sign in").click();

  // The editor: a chore that needs a photo, with a reference photo.
  await tab("Chores").click();
  await button(page, "New chore").click();
  await field(page, "Name").fill("Make your bed");
  await button(page, "Always the same").click();
  await button(page, "Billy").click();
  await visible(page.getByRole("switch", { name: "Needs a photo" })).click();
  await attachPhoto("Add photo");
  await shot(page, "20-reference");
  await button(page, "Add chore").click();
  await expect(text(page, "Make your bed", true)).toBeVisible();

  // Billy can't finish without a photo.
  await switchTo("Billy");
  await button(page, "Done ✓").click();
  await expect(text(page, "Make it look like this.")).toBeVisible();
  await expect(button(page, "Add a photo first")).toBeDisabled();
  await attachPhoto("Add photo");
  await shot(page, "21-proof");
  await button(page, "All done! ✓").click();
  await expect(text(page, /Waiting for review · 1/)).toBeVisible();

  // Mom sees both photos, drops a pin, and sends it back.
  await switchTo("Mom", "4321");
  await tab("Review").click();
  await expect(text(page, "Their photo")).toBeVisible();
  await expect(text(page, "Reference")).toBeVisible();
  await shot(page, "22-review-photos");
  await button(page, "Needs work").click();
  await button(page, "Mark up the photo").click();
  const photo = visible(page.getByRole("button", { name: "Photo: tap to add a pin" }));
  await photo.click({ position: { x: 60, y: 40 } });
  await field(page, "Pin 1").fill("Pillow goes at the top");
  await page.waitForTimeout(400); // let the viewer finish fading in
  await shot(page, "23-markup");
  await button(page, "Done").click();
  await expect(button(page, "Mark up the photo (1 pin)")).toBeVisible();
  await button(page, "Send back").click();
  await expect(text(page, "All caught up!")).toBeVisible();

  // Billy sees where.
  await switchTo("Billy");
  await button(page, "See the spot marked on your photo ›").click();
  await expect(text(page, "Pillow goes at the top")).toBeVisible();
  await shot(page, "24-pins-for-kid");
});

/** Signs up Mom with a family, Billy, and a quick-switch PIN, through the API. */
async function familyWithBilly(label: string) {
  const email = `e2e-${label}-${Date.now()}@example.com`;
  const password = "correct horse battery";
  const { tokens } = await api<{ tokens: { accessToken: string } }>("/v1/auth/signup", {
    method: "POST",
    body: { email, password, displayName: "Mom" },
  });
  const token = tokens.accessToken;
  const created = await api<{ family: { id: string }; members: { id: string }[] }>("/v1/families", {
    method: "POST",
    token,
    body: { name: "The Earners", timeZone: "America/Chicago" },
  });
  const familyId = created.family.id;
  await api(`/v1/families/${familyId}/children`, {
    method: "POST",
    token,
    body: { displayName: "Billy" },
  });
  await api(`/v1/families/${familyId}/members/${created.members[0]!.id}`, {
    method: "PATCH",
    token,
    body: { pin: "4321" },
  });
  return { email, password, token, familyId };
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/sign-in");
  await field(page, "Email").fill(email);
  await field(page, "Password").fill(password);
  await button(page, "Sign in").click();
}

const tabOf = (page: Page, name: string) =>
  visible(page.getByRole("tab", { name: new RegExp(name) }));

async function switchPerson(page: Page, name: string, pin?: string) {
  await tabOf(page, "Me").click();
  await button(page, "Switch person").click();
  await button(page, name).click();
  if (pin !== undefined) {
    for (const digit of pin) await button(page, digit).click();
    await button(page, "Done").click();
  }
}

test("rewards: points, the job board, and asking for a reward", async ({ page }) => {
  const { email, password } = await familyWithBilly("points");
  await signIn(page, email, password);

  // Turn on points and add a reward to the catalog.
  await tabOf(page, "Family").click();
  await button(page, "Rewards settings").click();
  await button(page, "Points").click();
  await field(page, "New reward").fill("Screen time");
  await field(page, "Cost in points").fill("50");
  await button(page, "Add reward").click();
  await expect(text(page, "50 pts", true)).toBeVisible();
  await shot(page, "30-rewards-settings");
  await button(page, "Back").click();

  // An extra job on the job board, worth 60 points.
  await tabOf(page, "Chores").click();
  await button(page, "New chore").click();
  await button(page, "Extra job").click();
  await field(page, "Name").fill("Wash the car");
  await button(page, "Job board").click();
  await field(page, "Points").fill("60");
  await shot(page, "31-extra-job");
  await button(page, "Add chore").click();
  await expect(text(page, /Job board \(anyone can claim it\)/)).toBeVisible();

  // Billy sees it on the board, claims it, and does it.
  await switchPerson(page, "Billy");
  await expect(text(page, "Job board · 1")).toBeVisible();
  await expect(text(page, "+60 pts", true)).toBeVisible();
  await shot(page, "32-job-board");
  await button(page, "Claim Wash the car").click();
  await expect(text(page, "To do · 1")).toBeVisible();
  await expect(button(page, "Give Wash the car back to the job board")).toBeVisible();
  await button(page, "Done ✓").click();
  await expect(text(page, /Waiting for review · 1/)).toBeVisible();
  await button(page, "My rewards: 0 pts").click();
  await expect(text(page, "60 pts waiting for review")).toBeVisible();
  await shot(page, "33-pending");
  await button(page, "Back").click();

  // Mom approves; the points land.
  await switchPerson(page, "Mom", "4321");
  await tabOf(page, "Review").click();
  await button(page, "Approve Wash the car by Billy").click();
  await expect(text(page, "All caught up!")).toBeVisible();

  // Billy spends 50 of his 60 points; they're held right away.
  await switchPerson(page, "Billy");
  await button(page, "My rewards: 60 pts").click();
  await button(page, "Ask for Screen time").click();
  await expect(text(page, "WAITING", true)).toBeVisible();
  await expect(visible(page.getByLabel("Balance: 10 pts"))).toBeVisible();
  await expect(button(page, "Ask for Screen time")).toBeDisabled();
  await shot(page, "34-asked");
  await button(page, "Back").click();

  // Mom sees the request in Review and says yes.
  await switchPerson(page, "Mom", "4321");
  await tabOf(page, "Review").click();
  await expect(text(page, "Reward requests · 1")).toBeVisible();
  await shot(page, "35-request");
  await button(page, "Approve Screen time for Billy").click();
  await expect(text(page, "All caught up!")).toBeVisible();
});

test("rewards: real money, with a payout larger than the balance", async ({ page }) => {
  const { email, password, token, familyId } = await familyWithBilly("money");
  await api(`/v1/families/${familyId}`, {
    method: "PATCH",
    token,
    body: { rewardCurrency: "MONEY" },
  });
  await signIn(page, email, password);

  await tabOf(page, "Family").click();
  await button(page, "Rewards for Billy").click();
  await expect(visible(page.getByLabel("Balance: $0.00"))).toBeVisible();
  await button(page, "Record payout").click();
  await field(page, "Amount").fill("5");
  await field(page, "Note (optional)").fill("Allowance, paid ahead");
  await visible(page.getByRole("button", { name: "Record payout" }).last()).click();
  await expect(visible(page.getByLabel("Balance: -$5.00"))).toBeVisible();
  await expect(text(page, "Paid out: Allowance, paid ahead")).toBeVisible();
  await shot(page, "36-advance");

  // A correction needs a note.
  await button(page, "Correction").click();
  await field(page, "Amount").fill("1.50");
  await button(page, "Save correction").click();
  await expect(text(page, "Say what you're correcting.")).toBeVisible();
  await field(page, "What happened").fill("Forgot last week's car wash");
  await button(page, "Save correction").click();
  await expect(visible(page.getByLabel("Balance: -$3.50"))).toBeVisible();
});

test("progress: family goal, XP, a badge, and a level-up celebration", async ({ page }) => {
  const { email, password, token, familyId } = await familyWithBilly("progress");
  const family = await api<{ members: { id: string; displayName: string }[] }>(
    `/v1/families/${familyId}`,
    { token },
  );
  const billyId = family.members.find((m) => m.displayName === "Billy")!.id;
  const today = new Date().toLocaleDateString("en-CA");
  await api(`/v1/families/${familyId}/chores`, {
    method: "POST",
    token,
    body: {
      name: "Feed the fish",
      effortMinutes: 60, // 60 XP: enough to reach level 2
      recurrence: { freq: "DAILY", startDate: today },
      deadlineMinutes: 24 * 60,
      assignMode: "FIXED",
      eligibleMembershipIds: [billyId],
    },
  });
  await signIn(page, email, password);

  // A shared family goal.
  await tabOf(page, "Family").click();
  await button(page, "Rewards settings").click();
  await field(page, "Goal").fill("Pizza Night");
  await button(page, "Start the goal").click();
  await expect(text(page, 'Now: "Pizza Night", 0 of 1000 XP.')).toBeVisible();
  await shot(page, "40-goal-settings");
  await button(page, "Back").click();

  // Billy sees the goal and what the chore is worth, then does it.
  await switchPerson(page, "Billy");
  await expect(text(page, "Pizza Night", true)).toBeVisible();
  await expect(text(page, "+60 XP", true)).toBeVisible();
  await expect(button(page, "My progress: Level 1")).toBeVisible();
  await button(page, "Done ✓").click();
  await expect(text(page, /Waiting for review · 1/)).toBeVisible();

  await switchPerson(page, "Mom", "4321");
  await tabOf(page, "Review").click();
  await button(page, "Approve Feed the fish by Billy").click();
  await expect(text(page, "All caught up!")).toBeVisible();

  // Billy is told once: level 2 and his first badge; the goal moved.
  await switchPerson(page, "Billy");
  await expect(text(page, "🎉 Level 2!")).toBeVisible();
  await expect(text(page, "🏅 New badge: First chore")).toBeVisible();
  await expect(text(page, "60 / 1000 XP")).toBeVisible();
  await shot(page, "41-celebration");
  await button(page, "Nice!").click();
  await button(page, "My progress: Level 2 · 1-day streak").click();
  await expect(text(page, "Level 2", true)).toBeVisible();
  await expect(visible(page.getByLabel("First chore, earned"))).toBeVisible();
  await expect(text(page, "Chores done", true)).toBeVisible();
  await expect(text(page, /^1 of 1 done \(100%\)/)).toBeVisible();
  await shot(page, "42-progress");
});

test("notifications: the inbox and per-kind settings", async ({ page }) => {
  const { email, password, token, familyId } = await familyWithBilly("inbox");
  const family = await api<{ members: { id: string; displayName: string }[] }>(
    `/v1/families/${familyId}`,
    { token },
  );
  const billyId = family.members.find((m) => m.displayName === "Billy")!.id;
  await api(`/v1/families/${familyId}/chores`, {
    method: "POST",
    token,
    body: {
      name: "Sweep the porch",
      effortMinutes: 10,
      recurrence: { freq: "DAILY", startDate: new Date().toLocaleDateString("en-CA") },
      deadlineMinutes: 24 * 60,
      assignMode: "FIXED",
      eligibleMembershipIds: [billyId],
    },
  });
  await signIn(page, email, password);

  // Billy has been told about his new chore, and hands it in.
  await switchPerson(page, "Billy");
  await tabOf(page, "Me").click();
  await expect(button(page, "Notifications (1 new)")).toBeVisible();
  await button(page, "Notifications (1 new)").click();
  await expect(text(page, "New chore: Sweep the porch")).toBeVisible();
  await button(page, "Mark all read").click();
  await expect(text(page, "You're all caught up.")).toBeVisible();
  await button(page, "Back").click();
  await tabOf(page, "Today").click();
  await button(page, "Done ✓").click();
  await expect(text(page, /Waiting for review · 1/)).toBeVisible();

  // Mom is told, and sends it back with a note.
  await switchPerson(page, "Mom", "4321");
  await tabOf(page, "Me").click();
  await button(page, "Notifications (1 new)").click();
  await expect(text(page, "Billy handed in Sweep the porch")).toBeVisible();
  await shot(page, "50-parent-inbox");
  await visible(page.getByRole("button", { name: /New: Billy handed in Sweep the porch/ })).click();
  await button(page, "Needs work").click();
  await field(page, "Note (optional)").fill("The steps too");
  await button(page, "Send back").click();
  await expect(text(page, "Billy says it's done")).toBeHidden();
  await button(page, "Back").click(); // to the inbox
  await button(page, "Back").click(); // to the Me tab

  // Billy sees it; tapping it opens the chore.
  await switchPerson(page, "Billy");
  await tabOf(page, "Me").click();
  await button(page, "Notifications (1 new)").click();
  await expect(text(page, "Mom says: The steps too")).toBeVisible();
  await shot(page, "51-kid-inbox");
  await visible(page.getByRole("button", { name: /New: Try again: Sweep the porch/ })).click();
  await expect(text(page, "Mom asked for another try")).toBeVisible();
  await button(page, "Back").click();

  // His settings: kids don't see parent-only kinds; "Approved" can be turned off.
  await button(page, "Notification settings").click();
  await expect(text(page, "When someone hands in a chore")).toBeHidden();
  // How they reach him: kids have no email; this device's notifications have a
  // switch (the local API has no Web Push keys, and says so).
  await expect(text(page, "How you get them", true)).toBeVisible();
  await expect(text(page, "Daily email", true)).toBeHidden();
  await expect(text(page, "Notifications on this device", true)).toBeVisible();
  await expect(text(page, "Notifications aren't set up on this server yet.")).toBeVisible();
  await button(page, "When your chore is approved: Off").click();
  await expect(
    visible(page.getByRole("button", { name: "When your chore is approved: Off" })),
  ).toHaveAttribute("aria-selected", "true");
  await shot(page, "52-settings");
});

test("web sign-in keeps no tokens in page storage and survives a reload", async ({ page }) => {
  const email = `e2e-cookie-${Date.now()}@example.com`;
  await page.goto("/sign-in");
  await text(page, "New here? Create a family account").click();
  await field(page, "Your name").fill("Mom");
  await field(page, "Email").fill(email);
  await field(page, "Password (at least 8 characters)").fill("correct horse battery");
  await button(page, "Create account").click();
  await expect(text(page, "Let's set up your family. It takes about two minutes.")).toBeVisible();

  // The refresh token is an httpOnly cookie; page storage holds no token.
  // The cookie is scoped to the API's /v1/auth path.
  const cookies = await page.context().cookies(`${API}/v1/auth/refresh`);
  const refresh = cookies.find((c) => c.name === "trevana_rt");
  expect(refresh?.httpOnly).toBe(true);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(stored).not.toContain(refresh!.value);
  expect(stored).not.toMatch(/eyJ[\w-]+\.[\w-]+\./); // no JWT

  // Opening the app again (a fresh page load), the cookie signs us back in.
  // (From "/": the local static server has no fallback for deep links.)
  await page.goto("/");
  await expect(text(page, "Let's set up your family. It takes about two minutes.")).toBeVisible();
});

test("quick setup: kids by age and starter chores, planned in one go", async ({ page }) => {
  const email = `e2e-setup-${Date.now()}@example.com`;
  await page.goto("/sign-in");
  await text(page, "New here? Create a family account").click();
  await field(page, "Your name").fill("Mom");
  await field(page, "Email").fill(email);
  await field(page, "Password (at least 8 characters)").fill("correct horse battery");
  await button(page, "Create account").click();
  await field(page, "Family name").fill("The Starters");
  await button(page, "Create family").click();

  // A 4–6-year-old gets less time than the default.
  await field(page, "Name").fill("Sally");
  await button(page, "Ages 4–6").click();
  await button(page, "Add kid").click();
  await expect(text(page, "Ages 4–6 · 10 min on school days, 20 on weekends")).toBeVisible();
  await button(page, "Next").click();

  // Rooms: suggestions that suit a 4–6-year-old are ticked; chores for 7+ aren't.
  await expect(text(page, "Which rooms?", true)).toBeVisible();
  await expect(visible(page.getByRole("checkbox", { name: "Make your bed" }))).toBeChecked();
  await expect(
    visible(page.getByRole("checkbox", { name: "Load the dishwasher" })),
  ).not.toBeChecked();
  // Pets isn't picked by default; turning the room on brings its suggestions.
  await button(page, "Pets").click();
  await expect(
    visible(page.getByRole("checkbox", { name: "Feed the pet (morning)" })),
  ).toBeChecked();
  await shot(page, "60-setup-rooms");
  await visible(page.getByRole("button", { name: /^Add \d+ chores$/ })).click();

  await expect(text(page, "What do chores earn?", true)).toBeVisible();
  await button(page, "Next").click();
  await expect(text(page, /chores are planned for the week/)).toBeVisible();
  await shot(page, "61-setup-done");
  await button(page, "Go to Today").click();

  // The chores exist and are on the Chores tab.
  await visible(page.getByRole("tab", { name: /Chores/ })).click();
  await expect(text(page, "Make your bed", true)).toBeVisible();
  await expect(text(page, "Feed the pet (morning)", true)).toBeVisible();
});

test("plans: a new family is on the Pro trial and can see what Pro adds", async ({ page }) => {
  const email = `e2e-pro-${Date.now()}@example.com`;
  await page.goto("/sign-in");
  await text(page, "New here? Create a family account").click();
  await field(page, "Your name").fill("Mom");
  await field(page, "Email").fill(email);
  await field(page, "Password (at least 8 characters)").fill("correct horse battery");
  await button(page, "Create account").click();
  await field(page, "Family name").fill("The Trials");
  await button(page, "Create family").click();
  await button(page, "Skip").click(); // kids
  await button(page, "Skip").click(); // rooms
  await button(page, "Skip").click(); // rewards
  await button(page, "Invite the other parent").click();

  await expect(text(page, "Pro trial · 30 days left", true)).toBeVisible();
  await button(page, "See Trevana Pro").click();
  await expect(text(page, "Photo proof", true)).toBeVisible();
  await expect(text(page, "Basic, free forever", true)).toBeVisible();
  // The local API has no Stripe settings.
  await expect(text(page, "Purchases aren't set up on this server yet.")).toBeVisible();
  await shot(page, "70-pro");
});

test("installable app: manifest, icons, service worker, and opening offline", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(text(page, "Chores that get done, without the nagging")).toBeVisible();

  // The manifest the browser reads to offer "Install", with icons that load.
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBe("/manifest.webmanifest");
  const manifest = (await (await page.request.get(href!)).json()) as {
    name: string;
    display: string;
    icons: { src: string; purpose: string }[];
  };
  expect(manifest).toMatchObject({ name: "Trevana Family", display: "standalone" });
  expect(manifest.icons.map((i) => i.purpose)).toEqual(expect.arrayContaining(["any", "maskable"]));
  for (const icon of manifest.icons) {
    expect((await page.request.get(icon.src)).status()).toBe(200);
  }
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    "/icons/apple-touch-icon.png",
  );

  // The service worker takes over; one more load lets it cache the app.
  const script = await page.evaluate(() =>
    navigator.serviceWorker.ready.then((r) => r.active?.scriptURL ?? ""),
  );
  expect(script).toMatch(/\/sw\.js$/);
  await page.reload();
  await expect(text(page, "Chores that get done, without the nagging")).toBeVisible();

  // Offline, the app still opens (from the cache) instead of a browser error.
  await context.setOffline(true);
  await page.reload();
  await expect(text(page, "Chores that get done, without the nagging")).toBeVisible();
  await shot(page, "80-offline-shell");
  await context.setOffline(false);
});

/** The one-tap link in the latest email to this address (from the API's dev outbox). */
async function emailedLink(email: string): Promise<string> {
  const { messages } = await api<{ messages: { link: string | null }[] }>(
    `/v1/dev/outbox?to=${encodeURIComponent(email)}`,
  );
  const link = messages[0]?.link;
  if (!link) throw new Error(`No emailed link for ${email}`);
  return link;
}

test("one-tap links: confirm the email, then sign in from an emailed link", async ({
  page,
  browser,
}) => {
  const email = `e2e-link-${Date.now()}@example.com`;
  await page.goto("/sign-in");
  await text(page, "New here? Create a family account").click();
  await field(page, "Your name").fill("Mom");
  await field(page, "Email").fill(email);
  await field(page, "Password (at least 8 characters)").fill("correct horse battery");
  await button(page, "Create account").click();
  await field(page, "Family name").fill("The Links");
  await button(page, "Create family").click();
  await button(page, "Skip").click(); // kids
  await button(page, "Skip").click(); // rooms
  await button(page, "Skip").click(); // rewards
  await button(page, "Invite the other parent").click();

  // Until the address is confirmed, Today asks for it.
  await visible(page.getByRole("tab", { name: /Today/ })).click();
  await expect(text(page, "Confirm your email", true)).toBeVisible();
  await shot(page, "90-confirm-email");

  // The link in the sign-up email confirms it and opens the app.
  await page.goto(await emailedLink(email));
  await expect(text(page, "Hi Mom!", true)).toBeVisible();
  await expect(text(page, "Confirm your email", true)).toBeHidden();
  expect(page.url()).not.toContain("/go/");

  // Signed out, "Email me a sign-in link" signs back in without the password.
  await visible(page.getByRole("tab", { name: /Me/ })).click();
  await button(page, "Sign out").click();
  await text(page, "Email me a sign-in link instead").click();
  await expect(text(page, "No password needed", false)).toBeVisible();
  await field(page, "Email").fill(email);
  await button(page, "Email me a link").click();
  await expect(text(page, "Check your email", true)).toBeVisible();
  const signInLink = await emailedLink(email);
  await page.goto(signInLink);
  await expect(text(page, "Hi Mom!", true)).toBeVisible();

  // Tapping the same link again while signed in just opens the app.
  await page.goto(signInLink);
  await expect(text(page, "Hi Mom!", true)).toBeVisible();

  // Anywhere else (signed out), a used link explains what to do.
  const other = await browser.newPage();
  await other.goto(signInLink);
  await expect(text(other, "This link didn't work", true)).toBeVisible();
  await expect(
    text(other, "This link was already used. Sign in, or ask for a new link."),
  ).toBeVisible();
  await shot(other, "91-used-link");
  await other.close();
});

test("email settings: confirmed parents control the daily email; bad unsubscribe links explain", async ({
  page,
}) => {
  const email = `e2e-mail-${Date.now()}@example.com`;
  await page.goto("/sign-in");
  await text(page, "New here? Create a family account").click();
  await field(page, "Your name").fill("Mom");
  await field(page, "Email").fill(email);
  await field(page, "Password (at least 8 characters)").fill("correct horse battery");
  await button(page, "Create account").click();
  await field(page, "Family name").fill("The Mailers");
  await button(page, "Create family").click();
  await button(page, "Skip").click(); // kids
  await button(page, "Skip").click(); // rooms
  await button(page, "Skip").click(); // rewards
  await button(page, "Invite the other parent").click();

  // Unconfirmed: the daily email can't be turned on yet.
  await visible(page.getByRole("tab", { name: /Me/ })).click();
  await button(page, "Notifications").click();
  await button(page, "Notification settings").click();
  await expect(text(page, "Confirm your email address first", false)).toBeVisible();

  // Confirmed (the sign-up email's link): it's on, and can be switched off.
  await page.goto(await emailedLink(email));
  await expect(text(page, "Hi Mom!", true)).toBeVisible();
  await visible(page.getByRole("tab", { name: /Me/ })).click();
  await button(page, "Notifications").click();
  await button(page, "Notification settings").click();
  await expect(text(page, `A short summary each morning to ${email}.`)).toBeVisible();
  const toggle = visible(page.getByRole("switch", { name: "Daily email" }));
  await expect(toggle).toBeChecked();
  await shot(page, "92-delivery-settings");
  await toggle.click();
  await expect(toggle).not.toBeChecked();

  // An unsubscribe link that isn't real says so, and how to turn emails off.
  await page.goto("/unsubscribe?token=0195f3a2-7b1c-7d4e-8f00-123456789abc.forged-signature-000");
  await expect(text(page, "This link didn't work", true)).toBeVisible();
  await expect(text(page, "This unsubscribe link doesn't work.", false)).toBeVisible();
});

test("daily texts (Pro): add a number with consent, confirm the code, then remove it", async ({
  page,
}) => {
  // A different number each run: codes are limited per number per day.
  const local = `555${2 + Math.floor(Math.random() * 8)}${String(Date.now()).slice(-6)}`;
  const e164 = `+1${local}`;
  const shown = `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`;
  await page.goto("/sign-in");
  await text(page, "New here? Create a family account").click();
  await field(page, "Your name").fill("Mom");
  await field(page, "Email").fill(`e2e-text-${Date.now()}@example.com`);
  await field(page, "Password (at least 8 characters)").fill("correct horse battery");
  await button(page, "Create account").click();
  await field(page, "Family name").fill("The Texters");
  await button(page, "Create family").click();
  await button(page, "Skip").click(); // kids
  await button(page, "Skip").click(); // rooms
  await button(page, "Skip").click(); // rewards
  await button(page, "Invite the other parent").click();

  // A new family is on the Pro trial, so texts can be set up.
  await visible(page.getByRole("tab", { name: /Me/ })).click();
  await button(page, "Notifications").click();
  await button(page, "Notification settings").click();
  await field(page, "Mobile number (US or Canada)").fill(shown);
  await expect(button(page, "Text me a code")).toBeDisabled(); // consent first
  await visible(page.getByRole("checkbox", { name: /I agree to get one text a day/ })).click();
  await button(page, "Text me a code").click();
  // The code field appears once the text has gone out.
  await expect(field(page, "Code from the text")).toBeVisible();

  const { messages } = await api<{ messages: { body: string }[] }>(
    `/v1/dev/texts?to=${encodeURIComponent(e164)}`,
  );
  const code = /\b(\d{6})\b/.exec(messages[0]?.body ?? "")?.[1] ?? "";
  await field(page, "Code from the text").fill(code);
  await button(page, "Confirm my number").click();
  await expect(text(page, `A short summary each morning to ${shown}.`)).toBeVisible();
  await expect(visible(page.getByRole("switch", { name: "Daily text" }))).toBeChecked();
  await shot(page, "93-daily-text");

  await button(page, "Remove my number").click();
  await expect(field(page, "Mobile number (US or Canada)")).toBeVisible();
});

test("the public demo: look around a family without signing up; changes are turned off", async ({
  page,
}) => {
  await page.goto("/");
  await button(page, "Try the demo").click();
  await expect(text(page, "Hi Alex!", true)).toBeVisible();
  await expect(text(page, "You're looking at a demo family.", false)).toBeVisible();
  await shot(page, "95-demo-today");

  // Work waits for review (the kids handed some in), but approving is turned off.
  await visible(page.getByRole("tab", { name: /Review/ })).click();
  await expect(text(page, "Reward requests · 1", true)).toBeVisible();
  await expect(text(page, "Practice piano", true)).toBeVisible();
  await visible(page.getByRole("button", { name: /^Approve .+ by (Maya|Leo)$/ })).click();
  await expect(text(page, "This is the demo, so changes are turned off.", false)).toBeVisible();
  await shot(page, "96-demo-review");
});

test("family members: a kid gets their own login, becomes a parent, and a kid is removed", async ({
  page,
}) => {
  const stamp = Date.now();
  const momEmail = `e2e-members-${stamp}@example.com`;
  const password = "correct horse battery";
  await page.goto("/sign-in");
  await text(page, "New here? Create a family account").click();
  await field(page, "Your name").fill("Mom");
  await field(page, "Email").fill(momEmail);
  await field(page, "Password (at least 8 characters)").fill(password);
  await button(page, "Create account").click();
  await field(page, "Family name").fill("The Members");
  await button(page, "Create family").click();
  for (const kid of ["Sam", "Tia"]) {
    await field(page, "Name").fill(kid);
    await button(page, "Ages 14+").click();
    await button(page, "Add kid").click();
    await expect(text(page, kid, true)).toBeVisible();
  }
  await button(page, "Next").click(); // rooms
  await button(page, "Skip").click();
  await button(page, "Skip").click(); // rewards
  await button(page, "Invite the other parent").click();
  // The bottom tab (Today's Mine/Family switch is also a "Family" tab).
  await page
    .getByRole("tab", { name: "Family", exact: true })
    .filter({ visible: true })
    .last()
    .click();

  // Sam gets his own login code.
  await button(page, "Give Sam their own login").click();
  await expect(text(page, "Sam's own login", true)).toBeVisible();
  const code = (await visible(page.getByText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/)).textContent()) ?? "";
  await shot(page, "97-login-code");
  await button(page, "Done").click();

  // On "his" device: the code, his email and password.
  await visible(page.getByRole("tab", { name: /Me/ })).click();
  await button(page, "Sign out").click();
  await text(page, "Got a login code from a parent?").click();
  await expect(text(page, "Set up your login", true)).toBeVisible();
  await field(page, "Code").fill(code);
  await field(page, "Your email").fill(`e2e-sam-${stamp}@example.com`);
  await field(page, "Choose a password (at least 8 characters)").fill("sam's own password");
  await button(page, "Set up my login").click();
  await expect(text(page, "Hi Sam!", true)).toBeVisible();

  // Back as Mom: Sam can be made a parent now, and Tia removed.
  await visible(page.getByRole("tab", { name: /Me/ })).click();
  await button(page, "Sign out").click();
  await field(page, "Email").fill(momEmail);
  await field(page, "Password").fill(password);
  await button(page, "Sign in").click();
  // The bottom tab (Today's Mine/Family switch is also a "Family" tab).
  await page
    .getByRole("tab", { name: "Family", exact: true })
    .filter({ visible: true })
    .last()
    .click();
  await visible(page.getByRole("button", { name: "Make a parent: Sam" })).click();
  await expect(visible(page.getByRole("button", { name: "Make a kid: Sam" }))).toBeVisible();

  await visible(page.getByRole("button", { name: "Remove Tia from the family" })).click();
  await expect(text(page, "Remove Tia?", true)).toBeVisible();
  await shot(page, "98-remove");
  await button(page, "Remove").click();
  await expect(text(page, "Tia", true)).toBeHidden();
});

test("change password: with the current one, and after an emailed link without it", async ({
  page,
}) => {
  const email = `e2e-password-${Date.now()}@example.com`;
  const auth = await api<{ tokens: { accessToken: string } }>("/v1/auth/signup", {
    method: "POST",
    body: { email, password: "first password", displayName: "Pat" },
  });
  await api("/v1/families", {
    method: "POST",
    token: auth.tokens.accessToken,
    body: { name: "The Passwords", timeZone: "America/Chicago" },
  });

  await signIn(page, email, "first password");
  await expect(text(page, "Hi Pat!")).toBeVisible();
  await tabOf(page, "Me").click();
  await button(page, "Change password").click();
  await field(page, "Current password").fill("not it");
  await field(page, "New password (at least 8 characters)").fill("second password");
  await button(page, "Change password").click();
  await expect(text(page, /isn't your current password/)).toBeVisible();
  await field(page, "Current password").fill("first password");
  await button(page, "Change password").click();
  await expect(text(page, "Password changed", true)).toBeVisible();
  await shot(page, "98-password-changed");
  await button(page, "Done").click();
  // Back on Me before opening the link (two navigations at once cancel each other).
  await expect(button(page, "Change password")).toBeVisible();

  // Forgot it: an emailed sign-in link signs in, and then the old one isn't asked for.
  // (The change cancelled earlier unused links, like the sign-up confirmation.)
  await api("/v1/auth/email-link", { method: "POST", body: { email } }).catch(() => undefined);
  await page.goto(await emailedLink(email));
  await expect(text(page, "Hi Pat!")).toBeVisible();
  await page.goto("/password");
  await expect(text(page, /signed in from an emailed link/)).toBeVisible();
  await expect(page.getByLabel("Current password", { exact: true })).toHaveCount(0);
  await field(page, "New password (at least 8 characters)").fill("third password");
  await button(page, "Change password").click();
  await expect(text(page, "Password changed", true)).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, email, "third password");
  await expect(text(page, "Hi Pat!")).toBeVisible();
});

test("forgot your password from the sign-in screen, then send feedback", async ({ page }) => {
  const email = `e2e-reset-${Date.now()}@example.com`;
  const auth = await api<{ tokens: { accessToken: string } }>("/v1/auth/signup", {
    method: "POST",
    body: { email, password: "forgotten password", displayName: "Robin" },
  });
  await api("/v1/families", {
    method: "POST",
    token: auth.tokens.accessToken,
    body: { name: "The Resets", timeZone: "America/Chicago" },
  });

  await page.goto("/sign-in");
  await text(page, "Forgot your password?", true).click();
  // Wait for the new screen, or the sign-in screen's Email field (on its way out) gets picked.
  await expect(text(page, /send you a link to choose a new one/)).toBeVisible();
  await field(page, "Email").fill(email);
  await button(page, "Email me a reset link").click();
  await expect(text(page, "Check your email", true)).toBeVisible();

  // The emailed link opens Change password directly, without the old one.
  await page.goto(await emailedLink(email));
  await expect(text(page, /signed in from an emailed link/)).toBeVisible();
  await field(page, "New password (at least 8 characters)").fill("remembered password");
  await button(page, "Change password").click();
  await expect(text(page, "Password changed", true)).toBeVisible();
  await button(page, "Done").click();
  await expect(text(page, "Hi Robin!")).toBeVisible();

  // Feedback, from Me.
  await tabOf(page, "Me").click();
  await button(page, "Send feedback").click();
  await button(page, "Problem").click();
  await field(page, "Your message").fill("The photo button sometimes needs two taps.");
  await shot(page, "99-feedback");
  await button(page, "Send feedback").click();
  await expect(text(page, "Thank you!", true)).toBeVisible();
  const { messages } = await api<{ messages: { subject: string }[] }>(
    `/v1/dev/outbox?to=${encodeURIComponent("hello@trevana.app")}`,
  );
  expect(messages[0]?.subject).toBe("Trevana feedback (Problem) from Robin");

  await page.context().clearCookies();
  await signIn(page, email, "remembered password");
  await expect(text(page, "Hi Robin!")).toBeVisible();
});
