"""Takes the gameplay screenshots in docs/screenshots from the built game.

    npm run build && python3 tests/screenshots.py [names...]
"""
import asyncio, importlib.util, json, pathlib, sys

here = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("e2e", here / "e2e.py")
e = importlib.util.module_from_spec(spec)
spec.loader.exec_module(e)
OUT = here.parent / "docs" / "screenshots"
SAVE = json.dumps({"v": 1, "settings": {"quality": "high", "adaptive": False}, "progress": {}, "journal": [], "seenHelp": True})
THEMES = ["morning-dew", "golden-dream", "cloud-garden", "after-the-rain", "twilight-meadow", "moonlight"]
SEED = "784392"
ONLY = sys.argv[1:]


async def open_game(browser, query, size=(1280, 800), **kw):
    ctx = await browser.new_context(viewport={"width": size[0], "height": size[1]}, **kw)
    await ctx.add_init_script(f"if (!localStorage.getItem('one-lucky-planet:save:v1')) localStorage.setItem('one-lucky-planet:save:v1', {json.dumps(SAVE)})")
    page = await ctx.new_page()
    errors = []
    page.on("pageerror", lambda x: errors.append(str(x)))
    page.on("console", lambda m: errors.append(m.text[:300]) if m.type == "error" else None)
    await page.goto(f"{e.URL}?debug&nolock&{query}")
    g = e.G(page, errors)
    await g.ready()
    return ctx, g


async def snap(g, name, wait=4):
    await g.frames(wait)
    if g.errors:
        raise SystemExit(f"{name}: the game reported errors, not saving: {g.errors[:2]}")
    await g.page.screenshot(path=str(OUT / f"{name}.png"), timeout=300000)
    print("saved", name, flush=True)


async def title(b):
    ctx, g = await open_game(b, "theme=1")
    await snap(g, "title")
    await ctx.close()


async def themes(b):
    for i, name in enumerate(THEMES):
        ctx, g = await open_game(b, f"theme={i}&seed={SEED}", size=(960, 600))
        await g.enter()
        await g.frames(60)  # let the arrival message fade
        await g.page.evaluate("document.querySelector('.hud').classList.add('bare')")
        await snap(g, f"theme-{name}")
        await ctx.close()


async def play(b):
    ctx, g = await open_game(b, f"theme=1&seed={SEED}")
    await g.enter()
    await g.frames(50)
    await snap(g, "walking")
    await g.click("hint")
    for _ in range(3):
        await g.click("hint-more")
    await snap(g, "hints", 2)
    await g.click("hint-above")
    await g.settled("above")
    await snap(g, "hint-from-above", 10)
    await g.click("land")
    await g.settled("walk")
    await g.ev("window.__olp.gotoLucky(0.9, -0.75)")
    await g.ev("window.__olp.kneelOnLucky()")
    await g.kneeling()
    await g.frames(30)
    await snap(g, "inspecting")
    key = (await g.info())["lucky"]["key"]
    spot = None
    for _ in range(6):
        p = await g.ev("window.__olp.luckyScreen()")
        spot = await g.ev("""(([cx, cy, key]) => { for (let r = 0; r < 80; r += 4) for (let a = 0; a < 6.28; a += r ? 4 / r : 7) {
            const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
            if (window.__olp.keyAt(x, y) === key) return { x, y }; } return null; })([%f, %f, %d])""" % (p["x"], p["y"], key))
        if spot:
            break
        await g.ev("window.__olp.orbit(0.9, 0.2)")
        await g.frames(12)
    await g.page.mouse.click(spot["x"], spot["y"])
    await g.until("!!document.querySelector('.found-card')")
    await snap(g, "found", 40)
    await g.click("to-postcard")
    await g.until("document.querySelector('[data-testid=postcard]')?.src?.startsWith('data:image/jpeg')")
    await snap(g, "postcard", 6)
    src = await g.ev("document.querySelector('[data-testid=postcard]').src")
    import base64
    (OUT / "postcard-export.jpg").write_bytes(base64.b64decode(src.split(",", 1)[1]))
    await g.click("postcard-wander")
    await g.settled("walk")
    await g.page.keyboard.press("KeyJ")
    await g.frames(3)
    await g.page.fill("[data-testid=note]", "Found it just past the old stone, as the sky turned lilac.")
    await g.page.locator("[data-testid=note]").blur()
    await snap(g, "journal", 6)
    await ctx.close()


async def phone(b):
    ctx, g = await open_game(b, "theme=1", size=(390, 780), has_touch=True, is_mobile=True, device_scale_factor=2)
    await snap(g, "phone-title")
    await g.page.locator("[data-testid=play]").tap()
    await g.until("window.__olp.state()==='travel' && !window.__olp.info().transition")
    await g.page.touchscreen.tap(200, 300)
    await g.settled("walk")
    await g.frames(60)
    await snap(g, "phone-walking")
    await ctx.close()


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    async with e.async_playwright() as p:
        browser = await p.chromium.launch(executable_path=e.CHROME, args=e.ARGS)
        for job in (title, play, themes, phone):
            if not ONLY or job.__name__ in ONLY:
                await job(browser)
        await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
