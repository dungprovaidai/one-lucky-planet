"""End-to-end check of the built game with real mouse, key and touch input.

    npm run build && npm run test:e2e

Needs Python Playwright and a Chrome/Chromium. Set CHROME to its path if it is not
/usr/bin/google-chrome, and SHOTS=dir to keep screenshots.
"""
import asyncio, json, os, pathlib, sys, time
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = os.environ.get("URL") or (ROOT / "dist" / "index.html").as_uri()
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
SHOTS = os.environ.get("SHOTS")
ONLY = sys.argv[1:]
ARGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist",
        "--enable-webgl", "--allow-file-access-from-files", "--autoplay-policy=no-user-gesture-required"]

passed, failed = [], []


def check(ok, what):
    (passed if ok else failed).append(what)
    print(("  ok   " if ok else "  FAIL ") + what, flush=True)


class G:
    def __init__(self, page, errors):
        self.page, self.errors = page, errors

    async def ev(self, js):
        return await self.page.evaluate(js)

    async def until(self, js, timeout=240):
        await self.page.wait_for_function(js, timeout=timeout * 1000, polling=200)

    async def frames(self, n=2):
        await self.ev("new Promise(r => { let n = %d; const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); })" % n)

    async def click(self, testid):
        await self.page.locator(f"[data-testid={testid}]:visible").first.click(timeout=90000)
        await self.frames(2)

    async def visible(self, selector):
        return await self.page.locator(selector).first.is_visible()

    async def state(self):
        return await self.ev("window.__olp.state()")

    async def info(self):
        return await self.ev("window.__olp.info()")

    async def settled(self, state):
        await self.until(f"window.__olp.state()==='{state}' && !window.__olp.info().transition && !window.__olp.info().modal")

    async def kneeling(self):
        await self.until("window.__olp.state()==='inspect' && window.__olp.info().blend>=1")
        await self.frames(2)

    async def shot(self, name):
        if SHOTS:
            pathlib.Path(SHOTS).mkdir(parents=True, exist_ok=True)
            await self.page.screenshot(path=f"{SHOTS}/{name}.png", timeout=120000)

    async def ready(self):
        await self.until("window.__olp && document.getElementById('veil').classList.contains('gone')")
        await self.frames(3)

    async def enter(self):
        """From the title, travel to the current planet and skip the fly-in."""
        await self.click("play")
        await self.until("window.__olp.state()==='travel' && !window.__olp.info().transition")
        await self.page.keyboard.press("Space")
        await self.settled("walk")


async def session(browser, name, script, query="debug&nolock", **context):
    if ONLY and name not in ONLY:
        return
    context.setdefault("viewport", {"width": 880, "height": 560})
    print(f"\n[{name}]", flush=True)
    t = time.time()
    ctx = await browser.new_context(**context)
    page = await ctx.new_page()
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    await page.goto(URL + "?" + query)
    g = G(page, errors)
    try:
        await g.ready()
        await script(g)
    except Exception as e:
        check(False, f"{name}: stopped early: {str(e).splitlines()[0][:300]}")
        await g.shot(f"{name}-failure")
    check(not errors, f"{name}: no console errors" + (f" ({errors[:2]})" if errors else ""))
    await ctx.close()
    print(f"  ({time.time() - t:.0f}s)", flush=True)


# ---------------------------------------------------------------- scenarios

async def menus(g):
    info = await g.info()
    today = await g.ev("(()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})()")
    check(await g.state() == "title" and info["kind"] == "daily", "opens on the title with today's planet")
    await g.shot("title")
    for b in ["play", "random", "seed", "archive", "journal", "settings"]:
        check(await g.visible(f"[data-testid={b}]"), f"title button '{b}' is shown")

    await g.click("seed")
    check(await g.page.locator("[data-testid=seed-go]").is_disabled(), "seed: cannot visit an empty seed")
    await g.page.fill("[data-testid=seed-input]", "784392")
    check("Willow Acre" in await g.page.inner_text(".seed-preview"), "seed: previews the planet's name")
    await g.page.keyboard.press("Escape")
    await g.frames()
    check(not (await g.info())["modal"], "seed: Esc closes even while typing")

    await g.click("archive")
    await g.shot("archive")
    check(await g.page.locator(".day.selected").get_attribute("data-date") == today, "archive: today is selected")
    check(await g.page.locator("[data-testid=month-next]").is_disabled(), "archive: no future months")
    overlap = await g.ev("(()=>{const a=document.querySelector('.calendar').getBoundingClientRect(),b=document.querySelector('.day-detail').getBoundingClientRect();return b.top<a.bottom-1})()")
    check(not overlap, "archive: calendar and details do not overlap")
    await g.click("month-prev")
    check("November" in await g.page.inner_text(".month h3"), "archive: previous month")
    await g.click("close")

    await g.click("settings")
    await g.shot("settings")
    await g.click("quality-high")
    check((await g.info())["quality"] == "high", "settings: quality applies at once")
    lucky_high = (await g.info())["lucky"]
    await g.click("quality-low")
    check((await g.info())["lucky"] == lucky_high, "settings: quality does not move the clover")
    await g.page.fill("[data-testid=set-music]", "0.2")
    await g.page.fill("[data-testid=set-sensitivity]", "1.5")
    await g.page.locator("label.toggle:has([data-testid=set-reduceMotion])").click()
    await g.frames()
    await g.click("close")
    await g.page.reload()
    await g.ready()
    await g.click("settings")
    check(await g.page.input_value("[data-testid=set-music]") == "0.2", "settings: volume survives a reload")
    check(await g.page.is_checked("[data-testid=set-reduceMotion]"), "settings: toggles survive a reload")
    await g.click("defaults")
    check(await g.page.input_value("[data-testid=set-music]") == "0.55", "settings: restore defaults")
    await g.click("quality-low")
    await g.click("close")

    await g.click("journal")
    await g.shot("journal-empty")
    check(await g.visible("[data-testid=journal-play]"), "journal: gentle empty state")
    await g.click("close")

    before = (await g.info())["seed"]
    await g.click("random")
    await g.until("window.__olp.state()==='travel' && !window.__olp.info().transition")
    after = await g.info()
    check(after["kind"] == "random" and after["seed"] != before, "random planet travels somewhere new")
    await g.page.keyboard.press("Space")
    await g.settled("walk")

    await g.click("pause")
    check(await g.visible("[data-testid=resume]"), "pause menu opens")
    for b, probe in [("pause-hint", ".hint-list"), ("pause-journal", ".book"), ("pause-settings", ".settings")]:
        if not await g.visible(f"[data-testid={b}]"):
            await g.click("pause")
        await g.click(b)
        check(await g.visible(probe), f"pause: '{b}' opens")
        await g.page.keyboard.press("Escape")
        await g.frames()
    if not await g.visible("[data-testid=resume]"):
        await g.click("pause")
    await g.click("pause-hide")
    check(await g.ev("document.querySelector('.hud').classList.contains('bare')"), "pause: hide interface")
    check(not await g.visible(".place"), "hidden interface really is hidden")
    await g.page.keyboard.press("KeyU")
    await g.frames()
    check(await g.visible(".place"), "U brings the interface back")
    await g.page.keyboard.press("Escape")
    await g.frames()
    check((await g.info())["modal"], "Esc pauses")
    await g.page.keyboard.press("Escape")
    await g.frames()
    check(not (await g.info())["modal"], "Esc resumes")
    await g.click("pause")
    await g.click("pause-title")
    await g.settled("title")
    check((await g.info())["kind"] == "daily", "back to the title shows today's planet again")


async def walking(g):
    await g.enter()
    a = await g.info()
    await g.page.keyboard.down("KeyW")
    await g.frames(14)
    await g.page.keyboard.up("KeyW")
    b = await g.info()
    moved = sum((x - y) ** 2 for x, y in zip(a["feet"], b["feet"])) ** 0.5
    check(moved > 0.5, f"W walks forward ({moved:.1f} m)")
    h = await g.ev("window.__olp.heightAboveGround()")
    check(0.8 < h < 1.1, f"camera rides at eye height ({h:.2f} m)")
    await g.page.keyboard.down("KeyC")
    await g.frames(12)
    low = await g.ev("window.__olp.heightAboveGround()")
    await g.page.keyboard.up("KeyC")
    check(low < 0.65, f"C crouches ({low:.2f} m)")
    await g.frames(10)
    # drag to look
    v = g.page.viewport_size
    await g.page.mouse.move(v["width"] * 0.5, v["height"] * 0.4)
    await g.page.mouse.down()
    await g.page.mouse.move(v["width"] * 0.5, v["height"] * 0.75, steps=6)
    await g.page.mouse.up()
    await g.frames(4)
    check(await g.state() == "walk", "a drag looks around without kneeling")
    # a long way, all the way round: stays on the surface and out of the rocks
    await g.page.keyboard.down("ShiftLeft")
    await g.page.keyboard.down("KeyW")
    worst = 0
    for _ in range(8):
        await g.frames(12)
        h = await g.ev("window.__olp.heightAboveGround()")
        worst = max(worst, abs(h - 0.95))
    await g.page.keyboard.up("KeyW")
    await g.page.keyboard.up("ShiftLeft")
    c = await g.info()
    travelled = sum((x - y) ** 2 for x, y in zip(b["feet"], c["feet"])) ** 0.5
    check(travelled > 6 and worst < 0.4, f"a long walk stays on the ground (moved {travelled:.0f} m, height error {worst:.2f} m)")
    await g.shot("after-walk")


async def find(g):
    await g.click("seed")
    await g.page.fill("[data-testid=seed-input]", "784392")
    await g.click("seed-go")
    await g.until("window.__olp.state()==='travel' && !window.__olp.info().transition")
    await g.page.keyboard.press("Space")
    await g.settled("walk")
    await g.shot("walk")

    # hints: four levels, free, saved
    await g.click("hint")
    for level in range(1, 5):
        await g.click("hint-more")
        check((await g.info())["hintLevel"] == level, f"hint level {level} revealed")
    check(not await g.visible("[data-testid=hint-more]"), "no fifth hint is offered")
    await g.shot("hints")
    await g.click("hint-above")
    await g.settled("above")
    await g.frames(4)
    await g.shot("hint-above")
    await g.click("land")
    await g.settled("walk")
    check(True, "see from above, and back down")

    await g.ev("window.__olp.gotoLucky(0.9, -0.75)")
    await g.frames(4)
    p = await g.ev("window.__olp.luckyScreen()")
    await g.page.mouse.click(p["x"], p["y"])
    await g.kneeling()
    check(True, "a click on the meadow kneels there")
    await g.shot("inspect")

    # look for the lucky plant on screen; orbit a little if something is over it
    key = (await g.info())["lucky"]["key"]
    spot = None
    for attempt in range(6):
        p = await g.ev("window.__olp.luckyScreen()")
        spot = await g.ev("""(([cx, cy, key]) => { for (let r = 0; r < 60; r += 4) for (let a = 0; a < 6.28; a += r ? 4 / r : 7) {
            const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
            if (window.__olp.keyAt(x, y) === key) return { x, y }; } return null; })([%f, %f, %d])""" % (p["x"], p["y"], key))
        if spot:
            break
        await g.ev("window.__olp.orbit(0.9, 0.2)")
        await g.frames(12)
    check(spot is not None, "the four-leaf clover can be picked out")

    # choosing a neighbour, or bare ground, never collects
    others = await g.ev("""(([cx, cy, key]) => { const out = []; for (let x = cx - 150; x <= cx + 150; x += 37) for (let y = cy - 110; y <= cy + 110; y += 31) {
        const k = window.__olp.keyAt(x, y); if (k && k !== key && out.length < 3) out.push({ x, y }); } return out; })([%d, %d, %d])""" % (spot["x"], spot["y"], key))
    for o in others:
        await g.page.mouse.click(o["x"], o["y"])
        await g.frames(2)
    check(len(others) > 0 and await g.state() == "inspect" and not (await g.info())["found"], f"{len(others)} neighbouring plants collect nothing")
    word = (await g.page.inner_text("[data-testid=say]")).lower()
    check(any(w in word for w in ("leaf", "leaves", "this one")), f"an ordinary clover gets a gentle word ({word!r})")
    # just outside the plant's own pixels does not collect either
    edge = await g.ev("""(([x, y, key]) => { let i = x; while (window.__olp.keyAt(i, y) === key && i < x + 200) i += 1; return { x: i + 1, y, k: window.__olp.keyAt(i + 1, y) }; })([%d, %d, %d])""" % (spot["x"], spot["y"], key))
    if edge["k"] != key:
        await g.page.mouse.click(edge["x"], edge["y"])
        await g.frames(2)
        check(not (await g.info())["found"], "a click just beside the plant does not collect it")

    await g.page.mouse.click(spot["x"], spot["y"])
    await g.frames(3)
    check(await g.state() == "discover", "clicking the four-leaf clover discovers it")
    await g.until("!!document.querySelector('.found-card')")
    await g.frames(3)
    await g.shot("found")
    j = await g.ev("window.__olp.journal()")
    check(len(j) == 1 and j[0]["photo"] and j[0]["stamp"] and j[0]["image"] > 2000, "saved to the journal with drawing, photo and stamp")
    await g.click("to-postcard")
    await g.until("document.querySelector('[data-testid=postcard]')?.src?.startsWith('data:image/jpeg')")
    await g.frames(3)
    await g.shot("postcard")
    async with g.page.expect_download(timeout=60000) as d:
        await g.page.locator("[data-testid=save-postcard]").click()
    download = await d.value
    check(download.suggested_filename == "one-lucky-planet-784392.jpg", "postcard can be saved")
    await g.click("postcard-wander")
    await g.settled("walk")
    check("1 / 1" in await g.page.inner_text("[data-testid=count]"), "count reads 1 / 1 and you can keep wandering")

    await g.click("hint")
    check(not (await g.info())["modal"], "no hints needed once found")

    await g.page.keyboard.press("KeyJ")
    await g.frames(2)
    await g.page.fill("[data-testid=note]", "under a golden sky")
    await g.shot("journal")
    await g.click("journal-postcard")
    await g.until("!!document.querySelector('.modals [data-testid=postcard]')?.src")
    await g.click("postcard-back")
    check(await g.visible(".book"), "journal reopens an old postcard and returns")

    # inside a host that blocks downloads but offers its own saver, that is used
    await g.ev("window.claude = { use: async () => ({ save: async (r) => { window.__saved = [r.filename, r.data.size]; return { status: 'saved' }; } }) }")
    await g.click("journal-postcard")
    await g.until("!!document.querySelector('.modals [data-testid=postcard]')?.src")
    await g.page.locator(".modals [data-testid=save-postcard]").click()
    await g.until("!!window.__saved", 30)
    name, size = await g.ev("window.__saved")
    check(name == "one-lucky-planet-784392.jpg" or (name.endswith(".jpg") and size > 20000), "postcard saves through a host's own saver")
    await g.click("postcard-back")
    await g.ev("window.claude = { use: async () => null }")
    await g.click("journal-postcard")
    await g.frames(3)
    check(await g.page.locator(".modals [data-testid=save-postcard]").count() == 0, "no save button where saving is impossible")
    await g.click("postcard-back")
    await g.ev("delete window.claude")
    await g.click("close")

    await g.page.reload()
    await g.ready()
    await g.click("journal")
    check(await g.page.input_value("[data-testid=note]") == "under a golden sky", "journal and note are restored after a reload")
    await g.click("journal-visit")
    await g.until("window.__olp.state()==='travel' && !window.__olp.info().transition")
    await g.page.keyboard.press("Space")
    await g.settled("walk")
    check((await g.info())["found"], "revisiting remembers the find")
    await g.ev("window.__olp.gotoLucky(0.9, -0.75)")
    await g.ev("window.__olp.kneelOnLucky()")
    await g.kneeling()
    gone = await g.ev("""(() => { const p = window.__olp.luckyScreen(), key = window.__olp.info().lucky.key;
        for (let dx = -30; dx <= 30; dx += 6) for (let dy = -30; dy <= 30; dy += 6) if (window.__olp.keyAt(p.x + dx, p.y + dy) === key) return false; return true; })()""")
    check(gone and len(await g.ev("window.__olp.journal()")) == 1, "no second reward: the plant stays in the journal")
    await g.click("stand")
    await g.settled("walk")
    check(True, "stand up returns to walking")


async def phone(g):
    check(await g.ev("matchMedia('(pointer: coarse)').matches"), "phone: touch layout is detected")
    await g.shot("phone-title")
    inside = await g.ev("[...document.querySelectorAll('.menu .btn')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.height >= 36 })")
    check(inside, "phone: every title button fits and is large enough")
    await g.page.locator("[data-testid=play]").tap()
    await g.until("window.__olp.state()==='travel' && !window.__olp.info().transition")
    await g.page.touchscreen.tap(200, 300)
    await g.settled("walk")
    check(await g.visible(".touch-pad"), "phone: walking pad is shown")
    a = await g.info()
    cdp = await g.page.context.new_cdp_session(g.page)
    box = await g.page.locator(".touch-pad").bounding_box()
    cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    async def touch(kind, pts):
        await cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(pts)]})
    await touch("touchStart", [(cx, cy)])
    await touch("touchMove", [(cx, cy - 40)])
    await g.frames(12)
    await touch("touchEnd", [])
    b = await g.info()
    check(sum((x - y) ** 2 for x, y in zip(a["feet"], b["feet"])) ** 0.5 > 0.4, "phone: the pad walks")
    await touch("touchStart", [(250, 300)])
    for i in range(1, 8):
        await touch("touchMove", [(250, 300 + i * 22)])
    await touch("touchEnd", [])
    await g.frames(4)
    check(await g.state() == "walk", "phone: dragging looks around")
    await g.ev("window.__olp.gotoLucky(0.9, -0.8)")
    await g.frames(3)
    await g.shot("phone-walk")
    p = await g.ev("window.__olp.luckyScreen()")
    await g.page.touchscreen.tap(p["x"], p["y"])
    await g.kneeling()
    check(True, "phone: tapping the meadow kneels")
    await g.shot("phone-inspect")
    d0 = await g.ev("window.__olp.luckyScreen()")
    await touch("touchStart", [(140, 400), (250, 400)])
    for i in range(1, 6):
        await touch("touchMove", [(140 + i * 14, 400), (250 + i * 24, 400)])
    await touch("touchEnd", [])
    await g.frames(10)
    d1 = await g.ev("window.__olp.luckyScreen()")
    check(abs(d0["x"] - d1["x"]) + abs(d0["y"] - d1["y"]) > 4, "phone: two fingers circle and zoom")
    await g.page.locator("[data-testid=stand]").tap()
    await g.settled("walk")
    await g.page.locator("[data-testid=pause]").tap()
    await g.frames(2)
    check(await g.visible("[data-testid=resume]"), "phone: pause by touch")


async def capture(g):
    """With the browser's mouse capture allowed (no ?nolock)."""
    await g.click("play")
    await g.until("window.__olp.state()==='travel' && !window.__olp.info().transition")
    await g.page.keyboard.press("Space")
    await g.settled("walk")
    v = g.page.viewport_size
    await g.page.mouse.click(v["width"] / 2, v["height"] * 0.75)
    await g.frames(4)
    if await g.state() == "walk" and not await g.ev("!!document.pointerLockElement"):
        await g.page.mouse.click(v["width"] / 2, v["height"] * 0.75)
        await g.frames(4)
    locked = await g.ev("!!document.pointerLockElement")
    print(f"  note: this browser {'captures' if locked else 'does not capture'} the mouse")
    if locked:
        await g.ev("window.__olp.face(-0.8)")
        await g.frames(3)
        await g.page.mouse.down()
        await g.page.mouse.up()
        await g.kneeling()
        check(not await g.ev("!!document.pointerLockElement"), "capture: kneeling frees the mouse for choosing")
        await g.page.keyboard.press("Escape")
        await g.settled("walk")
        check(True, "capture: Esc stands up")
    else:
        for _ in range(4):
            if await g.state() == "inspect":
                break
            await g.page.mouse.click(v["width"] / 2, v["height"] * 0.8)
            await g.frames(4)
        check(await g.state() == "inspect", "capture: without mouse capture, clicking still kneels")


async def same_everywhere(g):
    """The browser grows the same planets as Node did (tests/pinned.json)."""
    pinned = json.loads((ROOT / "tests" / "pinned.json").read_text())

    def close(a, b):
        if isinstance(a, dict):
            return a.keys() == b.keys() and all(close(a[k], b[k]) for k in a)
        if isinstance(a, list):
            return len(a) == len(b) and all(map(close, a, b))
        if isinstance(a, float) or isinstance(b, float):
            return abs(a - b) < 1e-6
        return a == b

    for want in pinned:
        got = await g.ev("window.__olp.grow(%s)" % json.dumps(want["seed"]))
        check(close(want, got), f"seed '{want['seed']}' grows {want['name']} here as in Node")


async def blocked_storage(g):
    await g.ev("1")
    check(await g.state() == "title", "opens even when storage is blocked")
    await g.enter()
    await g.ev("window.__olp.gotoLucky(0.9, -0.75)")
    check(await g.state() == "walk", "and can be played")


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=ARGS)
        await session(browser, "menus", menus)
        await session(browser, "seeds", same_everywhere, viewport={"width": 480, "height": 320})
        await session(browser, "walking", walking, viewport={"width": 720, "height": 450})
        await session(browser, "find", find)
        await session(browser, "phone", phone, viewport={"width": 390, "height": 780}, has_touch=True, is_mobile=True, device_scale_factor=1)
        await session(browser, "capture", capture, query="debug", viewport={"width": 720, "height": 450})
        if not ONLY or "storage" in ONLY:
            ctx = await browser.new_context(viewport={"width": 720, "height": 450})
            await ctx.add_init_script("Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });")
            page = await ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            await page.goto(URL + "?debug&nolock")
            g = G(page, errors)
            print("\n[storage]")
            try:
                await g.ready()
                await blocked_storage(g)
            except Exception as e:
                check(False, f"storage: {str(e).splitlines()[0]}")
            check(not errors, "storage: no page errors")
            await ctx.close()
        await browser.close()
    print(f"\n{len(passed)} passed, {len(failed)} failed")
    for f in failed:
        print("  FAIL", f)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    asyncio.run(main())
