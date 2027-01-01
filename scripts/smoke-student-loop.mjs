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


const WEB_URL = process.env.C360_WEB_URL || "http://127.0.0.1:5173";
const API_BASE = process.env.VITE_API_URL || "http://127.0.0.1:4000";
const EMAIL = process.env.C360_STUDENT_EMAIL || "student.demo@coaching360.local";
const PASSWORD = process.env.C360_STUDENT_PASSWORD || "";

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function run() {
  await assertSmokePrerequisites({ webUrl: WEB_URL, apiBase: API_BASE });

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const failedRequests = [];

  page.on("requestfailed", (req) => {
    failedRequests.push(`${req.method()} ${req.url()} -> ${req.failure()?.errorText || "failed"}`);
  });

  await page.goto(WEB_URL, { waitUntil: "networkidle" });

  // Sign in if the login form is visible (skip if a cached session already lands in StudentPortal)
  const emailInput = page.locator('input[type="email"]');
  if (await emailInput.count()) {
    await emailInput.fill(EMAIL);
    if (PASSWORD) {
      await page.locator('input[type="password"]').fill(PASSWORD);
    }
    await page.locator('button[type="submit"]').first().click();
  }

  // 1. Practice tab -> open MistakeRetryDrawer -> answer first question correctly
  await page.getByRole("button", { name: /Practice/i }).click();
  try {
    await page.getByText(/Retry Weak Concepts/i).first().waitFor({ timeout: 10000 });
  } catch (err) {
    await page.screenshot({ path: "scripts/smoke-debug.png", fullPage: true }).catch(() => {});
    const bodyText = await page.locator("body").innerText().catch(() => "");
    console.error("Smoke timeout on Practice tab. Visible text snippet:\n", bodyText.slice(0, 1200));
    throw err;
  }

  await page.getByRole("button", { name: /Start Mistake Retry/i }).click();
  const drawer = page.getByRole("dialog", { name: /Interactive Mistake Retry Drawer/i });
  await drawer.waitFor({ timeout: 5000 });

  // err-trig-1 correct answer: "sqrt(2) - 1"
  try {
    await drawer.getByRole("button", { name: /sqrt\(2\)\s*-\s*1|\u221a2\s*-\s*1/i }).first().click({ timeout: 10000 });
  } catch (err) {
    const drawerText = await drawer.innerText().catch(() => "");
    console.error("Drawer text before option click:\n", drawerText);
    throw err;
  }
  await drawer.getByRole("button", { name: /Check Answer/i }).click();
  try {
    await drawer.getByText(/Mastered!?|Correct!?|Resolved/i).first().waitFor({ timeout: 5000 });
  } catch (err) {
    const drawerText = await drawer.innerText().catch(() => "");
    console.error("Drawer text after Check Answer:\n", drawerText);
    throw err;
  }
  await drawer.getByRole("button", { name: /Close/i }).click();

  // 2. Verify Learn tab reflects updated syllabus readiness
  await page.getByRole("button", { name: /Learn/i }).click();
  const beforeReloadStorage = await page.evaluate(() => ({
    resolved: JSON.parse(localStorage.getItem("c360_resolved_mistakes_v1") || "[]"),
    syllabus: JSON.parse(localStorage.getItem("c360_combined_syllabus_v1") || "[]"),
  }));
  assert(beforeReloadStorage.resolved.length === 1, "expected 1 resolved mistake in localStorage");

  // 3. Reload persistence check
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Practice/i }).click();
  try {
    await page.getByText(/Retry Weak Concepts \(5 Qs\)/i).waitFor({ timeout: 10000 });
  } catch (err) {
    const state = await page.evaluate(() => ({
      resolved: localStorage.getItem("c360_resolved_mistakes_v1"),
      practiceText: document.body.innerText.slice(0, 1000),
    }));
    console.error("Post-reload Practice mismatch:", JSON.stringify(state, null, 2));
    await page.screenshot({ path: "scripts/smoke-reload-5qs.png", fullPage: true }).catch(() => {});
    throw err;
  }

  // 4. Reset Mistakes button
  const resetMistakesBtn = page.getByRole("button", { name: /Reset Mistakes/i });
  await resetMistakesBtn.click();
  try {
    await page.getByText(/Retry Weak Concepts \(6 Qs\)/i).waitFor({ timeout: 10000 });
  } catch (err) {
    const postReset = await page.evaluate(() => ({
      resolved: localStorage.getItem("c360_resolved_mistakes_v1"),
      body: document.body.innerText.slice(0, 1000),
    }));
    console.error("Post-Reset Mistakes mismatch:", JSON.stringify(postReset, null, 2));
    await page.screenshot({ path: "scripts/smoke-reset-6qs.png", fullPage: true }).catch(() => {});
    throw err;
  }
  assert(await resetMistakesBtn.isDisabled(), "Reset Mistakes should disable at 0 resolved");

  // 5. Reset Syllabus button on Learn tab + persistence after second reload
  await page.getByRole("button", { name: /Learn/i }).click();
  await page.getByRole("button", { name: /Reset Syllabus/i }).click();
  await page.reload({ waitUntil: "networkidle" });

  const afterResetStorage = await page.evaluate(() => ({
    resolved: JSON.parse(localStorage.getItem("c360_resolved_mistakes_v1") || "[]"),
    syllabus: JSON.parse(localStorage.getItem("c360_combined_syllabus_v1") || "[]"),
  }));
  assert(afterResetStorage.resolved.length === 0, "resolved mistakes should be empty after reset");

  const trigTopic = afterResetStorage.syllabus.find((t) => t.id === "s10-m-trig");
  assert(trigTopic && trigTopic.openMistakes === 4 && trigTopic.conceptScore === 64, "syllabus seed should be restored");
  assert(failedRequests.length === 0, `Unexpected failed requests: ${failedRequests.join("; ")}`);

  console.log("PASS: StudentPortal MistakeRetryDrawer, SyllabusReadinessCard, resets, and reload persistence verified.");
  await browser.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
