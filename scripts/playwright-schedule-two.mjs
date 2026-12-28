// Schedules two posts from a generated campaign, signed in by cookie instead of the sign-in UI.
//
// Required env vars (copy them from the browser's cookies for .cliposts.com; never commit them):
//   CLIPOSTS_ACCOUNT_ID   value of the AccountId cookie
//   CLIPOSTS_USER_ID      value of the UserId cookie
// Optional:
//   CLIPOSTS_EMAIL, CLIPOSTS_NAME   values of the Email and Name cookies
//   CLIPOSTS_BASE_URL     default http://localhost:7001 (the dev server)
//   CLIPOSTS_COOKIE_DOMAIN default "localhost". Use ".cliposts.com" with CLIPOSTS_BASE_URL=https://www.cliposts.com/publish for production.
//   CLIPOSTS_CORE_IDEA    the idea used to generate the campaign
//   HEADLESS=0            show the browser window
//
// Schedules the first two posts at 09:00 local time tomorrow. This creates real scheduled posts.

import { chromium } from "playwright";

const BASE_URL = (process.env.CLIPOSTS_BASE_URL ?? "http://localhost:7001").replace(/\/$/, "");
// Cookie domain must match the site: ".cliposts.com" for production, "localhost" for the dev server.
const COOKIE_DOMAIN = process.env.CLIPOSTS_COOKIE_DOMAIN ?? "localhost";
const IS_LOCAL = COOKIE_DOMAIN === "localhost";
const ACCOUNT_ID = process.env.CLIPOSTS_ACCOUNT_ID;
const USER_ID = process.env.CLIPOSTS_USER_ID;
const CORE_IDEA =
  process.env.CLIPOSTS_CORE_IDEA ?? "Tennis drills that help beginners build consistency in their first month.";

if (!ACCOUNT_ID || !USER_ID) {
  console.error("Set CLIPOSTS_ACCOUNT_ID and CLIPOSTS_USER_ID (values of the AccountId and UserId cookies).");
  process.exit(1);
}

function cookiesForSite() {
  const base = { domain: COOKIE_DOMAIN, path: "/", secure: !IS_LOCAL, sameSite: "Lax" };
  const cookies = [
    { ...base, name: "AccountId", value: ACCOUNT_ID },
    { ...base, name: "UserId", value: USER_ID },
  ];
  if (process.env.CLIPOSTS_EMAIL) cookies.push({ ...base, name: "Email", value: process.env.CLIPOSTS_EMAIL });
  if (process.env.CLIPOSTS_NAME) cookies.push({ ...base, name: "Name", value: process.env.CLIPOSTS_NAME });
  return cookies;
}

// Tomorrow at 09:00 in the machine's local time, formatted for <input type="datetime-local">.
function tomorrowNineAmLocal() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  const pad = (n) => `${n}`.padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function failIf(page, selector, message) {
  const count = await page.locator(selector).count();
  if (count > 0) throw new Error(message);
}

async function main() {
  const browser = await chromium.launch({ headless: process.env.HEADLESS !== "0" });
  const context = await browser.newContext();
  await context.addCookies(cookiesForSite());
  const page = await context.newPage();

  // 1. Generate a campaign. Generation is open to guests, so this needs no sign-in.
  await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.fill("textarea", CORE_IDEA);
  const generateButton = page.locator("button:has-text('Generate campaign')").first();
  await generateButton.waitFor({ state: "visible", timeout: 15000 });
  // The first click can land before React hydrates; retry like the other Playwright scripts do.
  for (let attempt = 0; attempt < 3; attempt++) {
    await generateButton.click();
    try {
      await page.waitForSelector(".modal:has-text('Select platform')", { timeout: 4000 });
      break;
    } catch {
      if (attempt === 2) throw new Error("Platform picker did not open after clicking Generate campaign.");
    }
  }
  await page.click(".modal button:has-text('Continue & generate')");
  await page.waitForURL(`${BASE_URL}/campaign`, { timeout: 60000 });
  console.log("OK: campaign generated");

  // 2. Confirm the cookies are recognised: no sign-in gate, and a schedule button.
  await page.waitForSelector("button:has-text('Schedule selected')", { timeout: 30000 });
  await page.waitForTimeout(1000);
  await failIf(page, ".modal:has-text('Sign in required')", "Sign-in modal appeared: the cookies were not recognised.");
  console.log("OK: signed in via cookies (no sign-in modal)");

  // 3. Select exactly two posts.
  const checkboxes = page.locator("label.checkbox input[type='checkbox']");
  const total = await checkboxes.count();
  if (total < 2) throw new Error(`Campaign has ${total} posts; need at least 2.`);
  // The real input is visually hidden behind the styled indicator, so force the state change.
  for (let i = 0; i < total; i++) {
    await checkboxes.nth(i).setChecked(false, { force: true });
  }
  await checkboxes.nth(0).setChecked(true, { force: true });
  await checkboxes.nth(1).setChecked(true, { force: true });
  console.log("OK: two posts selected");

  // 4. Schedule selected. If the platform is not connected, the app shows a connect prompt; stop there.
  await page.click("button:has-text('Schedule selected')");
  await page.waitForTimeout(800);
  await failIf(
    page,
    ".modal:has-text('Sign in required')",
    "Sign-in modal appeared after clicking Schedule selected: the cookies were not recognised.",
  );
  await failIf(
    page,
    ".modal:has-text('Connect')",
    "Connect prompt appeared: the selected platform is not connected to this account. Connect it in the app first.",
  );

  // 5. Set tomorrow 09:00 and confirm.
  await page.waitForSelector(".modal:has-text('Schedule posts')", { timeout: 15000 });
  const when = tomorrowNineAmLocal();
  await page.fill(".modal input[type='datetime-local']", when);
  console.log(`OK: start time set to ${when} (local)`);
  await page.click(".modal button:has-text('Confirm schedule')");

  // 6. Confirmation page.
  await page.waitForURL(`${BASE_URL}/campaign/confirmation*`, { timeout: 30000 });
  const url = new URL(page.url());
  const count = url.searchParams.get("count");
  const platform = url.searchParams.get("platform");
  const at = url.searchParams.get("at");
  console.log(`Confirmation: count=${count} platform=${platform} first at=${at}`);
  if (count !== "2") throw new Error(`Expected 2 scheduled posts, confirmation says ${count}.`);
  await page.waitForSelector("h1:has-text('Posts scheduled successfully')", { timeout: 15000 });
  console.log("OK: two posts scheduled");

  await browser.close();
}

main().catch((error) => {
  console.error(`FAILED: ${error.message}`);
  process.exit(1);
});
