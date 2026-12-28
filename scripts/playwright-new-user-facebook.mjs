// Headed walkthrough of the connect flow, run in three phases:
//   1. Guest (no cookies): generate, click Connect Facebook, and check the sign-in gate appears.
//   2. Signed in (cookies): disconnect Facebook if it is connected.
//   3. Signed in (cookies): connect Facebook. The Facebook popup opens; you log in and pick a Page there.
//      The script waits until the app shows Facebook as connected, then schedules two posts for tomorrow 09:00.
//
// A brand-new account cannot be created here (sign-up needs your email verification), so phases 2 and 3 use
// the existing account's cookies. Facebook login happens in the popup, by you.
//
// Required env vars: CLIPOSTS_ACCOUNT_ID, CLIPOSTS_USER_ID. Optional: CLIPOSTS_EMAIL, CLIPOSTS_NAME,
// CLIPOSTS_BASE_URL (default http://localhost:7001), CLIPOSTS_COOKIE_DOMAIN (default localhost).

import { chromium } from "playwright";
import { homedir } from "node:os";
import { join } from "node:path";

// Where the browser keeps its profile (cookies, Facebook login). Outside the repo on purpose.
const PROFILE_DIR = process.env.CLIPOSTS_PROFILE_DIR ?? join(homedir(), ".cliposts-playwright-profile");

const BASE_URL = (process.env.CLIPOSTS_BASE_URL ?? "http://localhost:7001").replace(/\/$/, "");
const COOKIE_DOMAIN = process.env.CLIPOSTS_COOKIE_DOMAIN ?? "localhost";
const IS_LOCAL = COOKIE_DOMAIN === "localhost";
const ACCOUNT_ID = process.env.CLIPOSTS_ACCOUNT_ID;
const USER_ID = process.env.CLIPOSTS_USER_ID;
const CORE_IDEA = "Tennis drills that help beginners build consistency in their first month.";
const LOGIN_WAIT_MS = 6 * 60 * 1000;

if (!ACCOUNT_ID || !USER_ID) {
  console.error("Set CLIPOSTS_ACCOUNT_ID and CLIPOSTS_USER_ID.");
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

function tomorrowNineAmLocal() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  const pad = (n) => `${n}`.padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Generate a campaign and land on the campaign page.
async function generateCampaign(page) {
  await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.fill("textarea", CORE_IDEA);
  const generateButton = page.locator("button:has-text('Generate campaign')").first();
  await generateButton.waitFor({ state: "visible", timeout: 15000 });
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
  await page.waitForSelector("button:has-text('Schedule selected')", { timeout: 30000 });
  await page.waitForTimeout(1000);
}

// Runs on the guest campaign page, before any cookies are added.
async function phaseGuest(page) {
  console.log("\n== Phase 1: guest (no cookies) ==");
  await page.click("button:has-text('Connect Facebook')");
  await page.waitForSelector(".modal:has-text('Sign in required')", { timeout: 10000 });
  console.log("OK: guest sees the sign-in gate before any Facebook login");
}

// Runs on the signed-in page that main() already loaded, so the app is not reloaded between phases.
async function phaseDisconnect(page) {
  console.log("\n== Phase 2: disconnect Facebook (signed in by cookies) ==");
  const disconnect = page.locator("button:has-text('Disconnect Facebook')");
  if ((await disconnect.count()) === 0) {
    console.log("OK: Facebook was not connected; nothing to disconnect");
  } else {
    await disconnect.click();
    await page.waitForSelector("button:has-text('Connect Facebook')", { timeout: 30000 });
    console.log("OK: Facebook disconnected");
  }
}

async function phaseConnectAndSchedule(context, page) {
  console.log("\n== Phase 3: connect Facebook and schedule two posts (signed in by cookies) ==");

  const isConnected = async () => (await page.locator("button:has-text('Disconnect Facebook')").count()) > 0;

  // Resolves true once the app shows Facebook as connected; false if the popup closes without a connection.
  const waitForConnectedOrPopupClose = async (popup) => {
    const connected = page
      .waitForSelector("button:has-text('Disconnect Facebook')", { timeout: LOGIN_WAIT_MS })
      .then(() => true)
      .catch(() => false);
    const closed = popup
      .waitForEvent("close", { timeout: LOGIN_WAIT_MS })
      .then(async () => {
        // The app polls every few seconds, so give it time to pick up a connection that just finished.
        await page.waitForTimeout(20000);
        return isConnected();
      })
      .catch(() => false);
    return Promise.race([connected, closed]);
  };

  let connected = false;
  for (let attempt = 1; attempt <= 3 && !connected; attempt++) {
    if (await isConnected()) {
      connected = true;
      break;
    }
    const popupPromise = context.waitForEvent("page", { timeout: 30000 });
    await page.click("button:has-text('Connect Facebook')");
    const popup = await popupPromise;
    console.log(`OK: Facebook popup opened (attempt ${attempt}). Log in and choose your Page in that window.`);
    console.log(`Waiting up to ${LOGIN_WAIT_MS / 60000} minutes for the app to show Facebook as connected...`);
    connected = await waitForConnectedOrPopupClose(popup);
    if (!connected) {
      console.log("The Facebook popup closed before the app showed Facebook as connected. Trying again.");
    }
    await popup.close().catch(() => {});
  }
  if (!connected) throw new Error("Facebook was not connected after 3 attempts.");
  console.log("OK: Facebook connected");

  // Schedule two posts.
  const checkboxes = page.locator("label.checkbox input[type='checkbox']");
  const total = await checkboxes.count();
  if (total < 2) throw new Error(`Campaign has ${total} posts; need at least 2.`);
  for (let i = 0; i < total; i++) await checkboxes.nth(i).setChecked(false, { force: true });
  await checkboxes.nth(0).setChecked(true, { force: true });
  await checkboxes.nth(1).setChecked(true, { force: true });

  await page.click("button:has-text('Schedule selected')");
  await page.waitForSelector(".modal:has-text('Schedule posts')", { timeout: 15000 });
  await page.fill(".modal input[type='datetime-local']", tomorrowNineAmLocal());
  await page.click(".modal button:has-text('Confirm schedule')");
  await page.waitForURL(`${BASE_URL}/campaign/confirmation*`, { timeout: 30000 });
  const url = new URL(page.url());
  console.log(`Confirmation: count=${url.searchParams.get("count")} platform=${url.searchParams.get("platform")}`);
  await page.waitForSelector("h1:has-text('Posts scheduled successfully')", { timeout: 15000 });
  console.log("OK: two posts scheduled");
}

// Log every main-page and popup navigation with a timestamp, so an unexpected redirect shows up in the output.
function logNavigation(label, page) {
  const stamp = () => new Date().toISOString().slice(11, 23);
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) console.log(`[${stamp()}] ${label} navigated to ${frame.url()}`);
  });
  page.on("close", () => console.log(`[${stamp()}] ${label} closed`));
}

async function main() {
  // Persistent profile: Facebook login is kept between runs. It lives outside the repo.
  const context = await chromium.launchPersistentContext(PROFILE_DIR, { headless: false });
  try {
    // Remove any Cliposts cookies left from the last run, so the guest check really is a guest.
    // The domain filter leaves the Facebook login untouched.
    await context.clearCookies({ domain: "localhost" });
    // One page for the whole run, so the home page loads only once.
    const page = context.pages()[0] ?? (await context.newPage());
    logNavigation("main page", page);
    context.on("page", (other) => {
      if (other !== page) logNavigation("popup", other);
    });
    await generateCampaign(page); // the only home-page load
    await phaseGuest(page);

    // Sign in by cookies, then reload the campaign page (not home) so the app reads them.
    await context.addCookies(cookiesForSite());
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector("button:has-text('Schedule selected')", { timeout: 30000 });
    // Connection status loads after the page. Wait for it, or the Connect/Disconnect check reads the wrong state.
    await page.waitForLoadState("networkidle");
    await page.waitForSelector("button:has-text('Connect Facebook'), button:has-text('Disconnect Facebook')", {
      timeout: 30000,
    });
    await page.waitForTimeout(2000);
    await phaseDisconnect(page);
    await phaseConnectAndSchedule(context, page);
  } catch (error) {
    // Keep the window open so the state can be inspected; close it after 10 minutes.
    console.error(`FAILED: ${error.message}`);
    console.error("The browser window stays open for 10 minutes so you can check where it stopped.");
    await new Promise((resolve) => setTimeout(resolve, 10 * 60 * 1000));
    await context.close();
    process.exit(1);
  }
  await context.close();
  console.log("\nDone.");
}

main().catch((error) => {
  console.error(`FAILED: ${error.message}`);
  process.exit(1);
});
