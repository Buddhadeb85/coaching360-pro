import assert from "node:assert/strict";
import { chromium } from "playwright";

async function assertServiceReachable(label, urls, timeoutMs = 2500) {
  const list = Array.isArray(urls) ? urls : [urls];
  let lastErr = null;

  for (const target of list) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(target, { method: "GET", signal: controller.signal });
      clearTimeout(timer);
      if (res.status < 500) return;
      lastErr = new Error(`HTTP ${res.status} from ${target}`);
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
    }
  }

  const reason = lastErr instanceof Error ? lastErr.message : String(lastErr || "unreachable");
  throw new Error(
    `Preflight failed: ${label} is not reachable (${list.join(", ")}) - ${reason}. Start the service and retry.`
  );
}

async function assertSmokePrerequisites({ webUrl, apiBase }) {
  await assertServiceReachable("Web server", [webUrl]);
  await assertServiceReachable("API server", [
    `${apiBase.replace(/\/$/, "")}/api/v1/health`,
    `${apiBase.replace(/\/$/, "")}/health`,
    apiBase,
  ]);
}


const BASE_URL = process.env.C360_WEB_URL || "http://localhost:5173";
const API_BASE = process.env.VITE_API_URL || "http://127.0.0.1:4000";

const ROLES = [
  {
    name: "PARENT",
    email: process.env.C360_PARENT_EMAIL || "parent.demo@coaching360.local",
    password: process.env.C360_PARENT_PASSWORD || "Parent@1234",
    expectedHeading: /Parent Portal/i,
    expectedSection: /Linked Ward Attendance/i,
  },
  {
    name: "INSTITUTE_ADMIN",
    email: process.env.C360_ADMIN_EMAIL || "admin.demo@coaching360.local",
    password: process.env.C360_ADMIN_PASSWORD || "Admin@1234",
    expectedHeading: /Institute Admin/i,
    expectedSection: /Students Directory/i,
  },
  {
    name: "INSTITUTE_OWNER",
    email: process.env.C360_OWNER_EMAIL || "owner@coaching360.local",
    password: process.env.C360_OWNER_PASSWORD || "Owner@1234",
    expectedHeading: /Owner Command/i,
    expectedSection: /Enrolled Students/i,
  },
];

async function verifyRole(browser, role) {
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    await page.goto(BASE_URL, { waitUntil: "networkidle" });

    // Fill login form (supports either email/password labels or input types)
    const emailInput = page.locator('input[type="email"], input[name="email"]').first();
    const passwordInput = page.locator('input[type="password"], input[name="password"]').first();

    await emailInput.waitFor({ timeout: 10000 });
    await emailInput.fill(role.email);
    await passwordInput.fill(role.password);

    const submitBtn = page.locator('button[type="submit"], button:has-text("Sign In"), button:has-text("Login")').first();
    await submitBtn.click();

    await page.getByRole("heading", { name: role.expectedHeading }).waitFor({ timeout: 10000 });
    await page.getByText(role.expectedSection).first().waitFor({ timeout: 10000 });

    const signOutBtn = page.getByRole("button", { name: /Sign Out/i }).first();
    assert(await signOutBtn.isVisible(), `${role.name}: Sign Out button should be visible`);
    await signOutBtn.click();

    await emailInput.waitFor({ timeout: 10000 });
    console.log(`PASS: ${role.name} (${role.email}) rendered portal and signed out cleanly.`);
  } catch (err) {
    const bodyText = await page.locator("body").innerText().catch(() => "");
    console.error(`FAIL: ${role.name} (${role.email})`);
    console.error("Visible text snippet:\n", bodyText.slice(0, 800));
    await page.screenshot({ path: `scripts/smoke-role-${role.name.toLowerCase()}.png`, fullPage: true }).catch(() => {});
    throw err;
  } finally {
    await context.close();
  }
}

async function run() {
  await assertSmokePrerequisites({ webUrl: BASE_URL, apiBase: API_BASE });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const role of ROLES) {
      await verifyRole(browser, role);
    }
    console.log("PASS: All non-student roles (PARENT, INSTITUTE_ADMIN, INSTITUTE_OWNER) verified.");
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
