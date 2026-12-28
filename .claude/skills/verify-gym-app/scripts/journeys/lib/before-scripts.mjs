// Forms must work, and keep what was typed, however early the user acts: with JavaScript off, and while the
// page's scripts are still loading (a tap on a slow phone before React has hydrated). Issues #101 and #105.

// Runs `use` with a page in a fresh browser context that has JavaScript turned off. Sign in again inside it.
export async function withoutScripts(page, use) {
  const context = await page.context().browser().newContext({ javaScriptEnabled: false, viewport: page.viewportSize() });
  try {
    return await use(await context.newPage());
  } finally {
    await context.close();
  }
}

// Runs `use` with a page in a fresh browser context whose script downloads can be held back.
// `holdScripts()` makes later `/_next/` script requests wait until `releaseScripts()`, so the server-rendered
// form can be filled in before React hydrates it. Sign in (scripts not held) inside it first.
export async function withScriptsHeld(page, use) {
  const context = await page.context().browser().newContext({ viewport: page.viewportSize() });
  let holding = false;
  let releaseScripts = () => {};
  const released = new Promise((resolve) => {
    releaseScripts = resolve;
  });
  await context.route("**/_next/static/**", async (route) => {
    if (holding) await released;
    await route.continue().catch(() => {});
  });
  const holdScripts = () => {
    holding = true;
  };
  try {
    return await use(await context.newPage(), { holdScripts, releaseScripts });
  } finally {
    releaseScripts();
    await context.close();
  }
}

// Waits until React has hydrated the element (it has attached its props to the DOM node).
export async function waitForHydration(locator) {
  const element = await locator.elementHandle();
  await locator.page().waitForFunction((node) => Object.keys(node).some((key) => key.startsWith("__reactProps")), element, { timeout: 30_000 });
}

// Clicks `submit` and holds the form's POST until `whilePending` has run, so it sees the form as it is while the
// server action is in flight. Returns what `whilePending` returns.
export async function whilePosting(page, submit, whilePending) {
  let letGo = () => {};
  const gate = new Promise((resolve) => {
    letGo = resolve;
  });
  let posted = () => {};
  const seen = new Promise((resolve) => {
    posted = resolve;
  });
  const handler = async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posted();
    await gate;
    await route.continue().catch(() => {});
  };
  await page.route("**/*", handler);
  try {
    await submit();
    await seen;
    return await whilePending();
  } finally {
    letGo();
    await page.unroute("**/*", handler);
  }
}

