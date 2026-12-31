// The built game (dist/) in a real browser, driven the way a player would.
const assert = require("node:assert/strict");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

let server, browser, url;

before(async () => {
  const { preview } = await import("vite");
  server = await preview({ preview: { port: 4173 } });
  url = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    // The full browser, not the cut-down headless one: pointer lock behaves differently there.
    channel: process.env.CI ? "chrome" : "chromium",
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

/** quality=3 keeps software rendering quick enough to test with. */
async function open(t, { query = "quality=3&seed=4", base = url, phone = false } = {}) {
  const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 960, height: 600 } });
  const page = await context.newPage();
  t.after(() => context.close());
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${base}?${query}`);
  await page.locator("#play").waitFor();
  return { page, errors };
}
const start = async (page) => {
  await page.locator("#play").click();
  await page.locator("#hud").waitFor();
  await page.locator("#panel.on").waitFor({ state: "hidden" });
  await page.waitForFunction(() => document.getElementById("clock").textContent !== "0:40");
};
const reads = (page, id, want) => page.waitForFunction(([id, want]) => new RegExp(want).test(document.getElementById(id).textContent), [id, want], { timeout: 15000 });
const number = async (page, id) => Number(await page.locator(`#${id}`).textContent());

test("loads cleanly and starts flying", async (t) => {
  const { page, errors } = await open(t);
  await start(page);
  await reads(page, "wave-name", "0 of 10 missions");
  await reads(page, "clock", "Patrol");
  assert.deepEqual(errors, []);
});

test("the single file runs from disk on its own", async (t) => {
  const asked = [];
  const { page, errors } = await open(t, { base: pathToFileURL(path.join(__dirname, "..", "dist", "arc-core-3d.html")).href });
  page.on("request", (r) => asked.push(r.url()));
  await start(page);
  await reads(page, "clock", "Patrol");
  assert.deepEqual(errors, []);
  assert.deepEqual(asked, []);
});

test("keys fly the suit: strafe, rise, boost", async (t) => {
  const { page } = await open(t);
  await start(page);
  await page.keyboard.down("KeyW");
  await reads(page, "speed", "2\\d");
  await page.keyboard.down("Shift");
  await reads(page, "mode", "Boost|Skim");
  await reads(page, "speed", "[56]\\d");
  await page.keyboard.up("Shift");
  await page.keyboard.up("KeyW");
  await reads(page, "mode", "Hover");
  const low = await number(page, "alt");
  await page.keyboard.down("Space");
  await page.waitForFunction((low) => Number(document.getElementById("alt").textContent) > low + 8, low);
});

test("pause stops the clock, and losing the window pauses", async (t) => {
  const { page } = await open(t, { query: "quality=3&seed=4&mission=1" });
  await start(page);
  await page.keyboard.press("KeyP");
  await page.locator("#resume").waitFor();
  const clock = await page.locator("#clock").textContent();
  await page.waitForTimeout(1500);
  assert.equal(await page.locator("#clock").textContent(), clock);
  await page.locator("#resume").click();
  await page.locator("#resume").waitFor({ state: "detached" });
  await page.evaluate(() => dispatchEvent(new Event("blur")));
  await page.locator("#resume").waitFor();
});

test("resuming at once does not pause again", async (t) => {
  const { page } = await open(t);
  await start(page);
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    dispatchEvent(new KeyboardEvent("keydown", { code: "KeyP" }));
    document.getElementById("resume").click();
  });
  await page.waitForTimeout(1000);
  assert.equal(await page.locator("#resume").count(), 0);
});

test("flying into a beacon gives a briefing, and the player starts the mission", async (t) => {
  const { page, errors } = await open(t);
  await start(page);
  // The first beacon is a little to the right of where the suit starts out looking.
  const steer = (keys, on) => page.evaluate(([keys, on]) => keys.forEach((code) => dispatchEvent(new KeyboardEvent(on ? "keydown" : "keyup", { code }))), [keys, on]);
  await page.evaluate(() => dispatchEvent(new MouseEvent("mousemove", { movementX: 176 })));
  await steer(["KeyW"], true);
  await page.locator("#accept").waitFor({ timeout: 25000 });
  await steer(["KeyW"], false);
  assert.match(await page.locator("#panel").textContent(), /First light.*Goal/s);
  await page.locator("#decline").click();
  await reads(page, "clock", "Patrol");
  assert.deepEqual(errors, []);
});

test("a mission can be left from the pause screen", async (t) => {
  const { page } = await open(t, { query: "quality=3&seed=4&mission=2" });
  await start(page);
  await reads(page, "goal", "Ring 1 of 12");
  await page.keyboard.press("KeyP");
  await page.locator('[data-do="abandon"]').click();
  await reads(page, "clock", "Patrol");
});

test("mute and fullscreen toggle", async (t) => {
  const { page } = await open(t);
  await start(page);
  await page.keyboard.press("KeyM");
  await page.locator("#b-mute.muted").waitFor();
  await page.keyboard.press("KeyF");
  await page.locator("#game.fill").waitFor();
  await page.keyboard.press("KeyF");
  await page.waitForFunction(() => !document.querySelector("#game.fill"));
});

test("the tuning drawer changes the game and reaches the Armory", async (t) => {
  const { page, errors } = await open(t, { query: "quality=3&seed=4&mission=1" });
  await start(page);
  await page.keyboard.press("KeyT");
  await page.locator("#s-hoverSpeed").fill("60");
  assert.equal(await page.locator("#o-hoverSpeed").textContent(), "60");
  await page.locator("#more-cells").click();
  await page.locator("#skip").click();
  while (await page.locator("[data-pick]").count()) await page.locator("[data-pick]").first().click();
  await page.locator("#launch").waitFor();
  const wallet = await number(page, "wallet");
  assert.ok(wallet >= 50);
  const buy = page.locator("[data-buy]:not(:disabled)").first();
  const cost = parseInt(await buy.textContent(), 10);
  await buy.click();
  assert.equal(await number(page, "wallet"), wallet - cost);
  await page.locator("[data-hold]").first().click();
  assert.equal(await page.locator('[data-hold][aria-pressed="true"]').count(), 1);
  await page.locator("#launch").click();
  await reads(page, "wave-name", "1 of 10 missions");
  await page.keyboard.down("KeyD");
  await reads(page, "speed", "5\\d|60");
  assert.deepEqual(errors, []);
});

test("a finished run shows results and can start again", async (t) => {
  const { page } = await open(t, { query: "quality=3&seed=4&mission=10" });
  await start(page);
  await reads(page, "wave-name", "The Warden");
  await page.keyboard.press("KeyT");
  await page.locator("#skip").click();
  await page.locator("#again").waitFor();
  assert.match(await page.locator("#panel h2").textContent(), /lights stay on/);
});

test("double-tapping starts a move, and a flip turns the view round", async (t) => {
  const { page, errors } = await open(t);
  await start(page);
  // Sent from inside the page, because a slow test machine cannot time a real double-tap.
  const twice = (code) =>
    page.evaluate((code) => {
      for (const type of ["keydown", "keyup", "keydown", "keyup"]) dispatchEvent(new KeyboardEvent(type, { code }));
    }, code);
  await twice("KeyD");
  await reads(page, "flow", "Roll");
  await page.waitForTimeout(2000);
  const heading = async () => {
    // Drop the last reading, so an old one cannot be mistaken for a new one.
    await page.evaluate(() => (document.getElementById("live").textContent = ""));
    await page.keyboard.press("KeyT");
    await reads(page, "live", "facing");
    const degrees = Number(/facing (\d+)/.exec(await page.locator("#live").textContent())[1]);
    await page.keyboard.press("KeyT");
    await page.locator("#resume").click();
    await page.locator("#resume").waitFor({ state: "detached" });
    return degrees;
  };
  const before = await heading();
  await twice("KeyS");
  await reads(page, "flow", "Flip");
  await page.waitForTimeout(1500);
  const turned = Math.abs((((await heading()) - before + 540) % 360) - 180);
  // Reaching for the Resume button moves the mouse, which also turns the view a little.
  assert.ok(turned > 90, `turned ${turned} degrees`);
  assert.deepEqual(errors, []);
});

/** Swaps in a pretend gamepad. `pad(page, { buttons, axes })` sets what is held. */
const pad = (page, { buttons = [], axes = [0, 0, 0, 0], connected = true } = {}) =>
  page.evaluate(([buttons, axes, connected]) => {
    const list = Array.from({ length: 17 }, (_, i) => ({ pressed: buttons.includes(i), touched: false, value: Number(buttons.includes(i)) }));
    navigator.getGamepads = () => (connected ? [{ index: 0, id: "Test pad", mapping: "standard", connected, axes, buttons: list }] : [null]);
    // Wait until the game has seen it.
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  }, [buttons, axes, connected]);
const tapPad = async (page, button) => {
  await pad(page, { buttons: [button] });
  await pad(page);
};

test("a gamepad flies, boosts, aims, fires and rolls", async (t) => {
  // A ring run has no beacons to drift into, which would open a briefing.
  const { page, errors } = await open(t, { query: "quality=3&seed=4&mission=2" });
  await tapPad(page, 0);
  await reads(page, "goal", "Ring 1 of 12");
  assert.equal(await page.locator("#c-dash kbd").textContent(), "RB");
  await pad(page, { axes: [0, -1, 0, 0] });
  await reads(page, "speed", "2\\d");
  await pad(page, { axes: [0, -1, 0, 0], buttons: [5] });
  await reads(page, "mode", "Boost|Skim");
  await pad(page);
  await reads(page, "mode", "Hover");
  await pad(page, { buttons: [6] });
  await page.waitForFunction(() => Number(document.getElementById("energy-n").textContent) < 95);
  const low = await number(page, "alt");
  await pad(page, { buttons: [0] });
  await page.waitForFunction((low) => Number(document.getElementById("alt").textContent) > low + 8, low);
  await tapPad(page, 2);
  await reads(page, "flow", "Roll");
  const facing = () => page.evaluate(() => Number(/facing (\d+)/.exec(document.getElementById("live").textContent)?.[1]));
  // The drawer reports the heading. Opening it by hand keeps the game running.
  await page.evaluate(() => (document.getElementById("tuning").hidden = false));
  await page.waitForFunction(() => /facing/.test(document.getElementById("live").textContent));
  const before = await facing();
  await pad(page, { axes: [0, 0, 1, 0] });
  await page.waitForFunction((before) => {
    const now = Number(/facing (\d+)/.exec(document.getElementById("live").textContent)[1]);
    const right = (now - before + 360) % 360;
    return right > 20 && right < 180;
  }, before);
  await pad(page);
  // Going back to the keyboard brings its hints back.
  await page.keyboard.press("KeyW");
  assert.equal(await page.locator("#c-dash kbd").textContent(), "Shift");
  assert.deepEqual(errors, []);
});

test("a gamepad works the menus, and unplugging it pauses", async (t) => {
  const { page, errors } = await open(t, { query: "quality=3&seed=4&mission=2" });
  await tapPad(page, 0);
  await reads(page, "goal", "Ring 1 of 12");
  await tapPad(page, 9);
  await page.locator("#resume:focus").waitFor();
  await tapPad(page, 1);
  await page.locator("#resume").waitFor({ state: "detached" });
  await pad(page, { connected: false });
  await page.locator("#resume").waitFor();
  await pad(page, { axes: [1, 0, 0, 0] });
  await page.locator('[data-do="abandon"]:focus').waitFor();
  await pad(page);
  await tapPad(page, 0);
  await reads(page, "clock", "Patrol");
  assert.deepEqual(errors, []);
});

test("a flick on a phone is a move, a slow drag is only aiming", async (t) => {
  const { page } = await open(t, { phone: true });
  await page.locator("#play").tap();
  await page.locator("#t-lance").waitFor();
  // Sent from inside the page, because a slow test machine cannot time a real flick.
  const drag = (dx, dy, time) =>
    page.evaluate(([dx, dy, time]) => {
      const view = document.getElementById("view");
      const send = (type, x, y, at) => {
        const e = new PointerEvent(type, { pointerId: 9, pointerType: "touch", clientX: x, clientY: y, bubbles: true, cancelable: true });
        Object.defineProperty(e, "timeStamp", { value: at });
        view.dispatchEvent(e);
      };
      send("pointerdown", 280, 380, 1000);
      send("pointermove", 280 + dx, 380 + dy, 1000 + time);
      send("pointerup", 280 + dx, 380 + dy, 1000 + time);
    }, [dx, dy, time]);
  await drag(90, 10, 600);
  await page.waitForTimeout(800);
  assert.equal(await page.locator("#flow").isVisible(), false);
  await drag(-90, 10, 90);
  await reads(page, "flow", "Roll");
  await page.waitForTimeout(2500);
  await drag(5, 90, 90);
  await reads(page, "flow", "Flip");
});

test("a phone can fly, boost, aim and fire with two thumbs", async (t) => {
  const { page, errors } = await open(t, { phone: true });
  await page.locator("#play").tap();
  await page.locator("#t-lance").waitFor();
  // Every button is reachable and none overlap.
  const boxes = await page.locator("#touch button, .tools button").evaluateAll((list) => list.map((b) => { const r = b.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, id: b.id }; }));
  for (const a of boxes) {
    assert.ok(a.l >= 0 && a.t >= 0 && a.r <= 390 && a.b <= 844 && a.w >= 44, a.id);
    for (const b of boxes) {
      const gap = Math.hypot((a.l + a.r - b.l - b.r) / 2, (a.t + a.b - b.t - b.b) / 2);
      if (a !== b) assert.ok(gap >= (a.w + b.w) / 2 - 1, `${a.id} overlaps ${b.id}`);
    }
  }
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, ...points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y, id]) => ({ x, y, id })) });
  await touch("touchStart", [90, 700, 1]);
  await touch("touchMove", [90, 640, 1]);
  await reads(page, "speed", "2\\d");
  await touch("touchMove", [90, 600, 1]);
  await reads(page, "mode", "Boost|Skim");
  // The other thumb holds the Lance and drags to aim at the same time.
  const lance = await page.locator("#t-lance").boundingBox();
  const at = [lance.x + 46, lance.y + 46, 2];
  await touch("touchStart", [90, 600, 1], at);
  await page.waitForFunction(() => Number(document.getElementById("energy-n").textContent) < 95);
  await touch("touchMove", [90, 600, 1], [at[0] - 60, at[1] - 40, 2]);
  await touch("touchEnd");
  await reads(page, "mode", "Hover");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(errors, []);
});
