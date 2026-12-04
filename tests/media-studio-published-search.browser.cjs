const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.MBW_PLAYWRIGHT_PATH || "playwright");

const root = path.resolve(__dirname, "..");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=", "base64");
const date = { scheduled_date: "2026-11-23", scheduled_time: "09:10" };
const carousel = {
  ...date, carousel_id: "CAR-CHOCO", carousel_title: "From feathers to frame",
  featured_birds: "Chocó Toucan", instagram_post_id: "published-1",
  images: [{ url: "/slide-1.png", name: "portrait.png" }, { url: "/slide-2.png", name: "second-view.png" }]
};
const reels = [
  {
    ...date, post_id: "reel-1", activity_name: "Birdwatching tour", youtube_title: "Chocó Toucan in Mindo",
    featured_birds: "Chocó Toucan", youtube_post_id: "kJ1Ujca8rUY", youtube_url: "https://youtu.be/dQw4w9WgXcQ?si=example"
  },
  {
    ...date, post_id: "reel-2", activity_name: "Cloud forest tour", instagram_post_id: "published-2",
    reel_description: "We talked about a Chocó Toucan during this walk."
  },
  {
    ...date, post_id: "reel-3", activity_name: "Chocó Toucan draft", status: "draft",
    youtube_url: "https://www.youtube.com/watch?v=kJ1Ujca8rUY"
  },
  {
    ...date, post_id: "reel-4", activity_name: "Night walk encounters", instagram_post_id: "published-4",
    youtube_url: "https://example.com/watch?v=kJ1Ujca8rUY"
  },
  ...Array.from({ length: 13 }, (_, i) => ({
    ...date, post_id: "reel-history-" + i, activity_name: "Hummingbird tour " + i, instagram_post_id: "historical-" + i
  }))
];

async function run() {
  const executablePath = process.env.MBW_CHROME_PATH;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "http://localhost:4173" });
      let carouselOffline = false;
      await context.route("**/*", async (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname === "/api/admin/reels") return route.fulfill({ json: { reels } });
        if (pathname === "/api/admin/carousels") return route.fulfill(carouselOffline ?
          { status: 503, json: { ok: false } } : { json: { carousels: [carousel] } });
        if (pathname === "/api/admin/media-insights") return route.fulfill({ json: {} });
        if (/^\/slide-[12]\.png$/.test(pathname)) return route.fulfill({ contentType: "image/png", body: png });
        if (!/^\/(?:media\/|assets\/)/.test(pathname)) return route.abort();
        const file = path.join(root, "admin", pathname === "/media/" ? "media/index.html" : pathname);
        try { return await route.fulfill({ path: file }); }
        catch { return route.abort(); }
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("http://localhost:4173/media/");
      const search = page.getByRole("searchbox", { name: "Search published media" });
      const status = page.locator("#publishedSearchStatus");
      const titles = page.locator(".publishedResult h3");
      await search.fill("choco-toucan");
      await status.getByText("Showing 3 of 3 published matches.").waitFor();
      assert.deepEqual((await titles.allTextContents()).slice(0, 2).sort(),
        ["Chocó Toucan in Mindo", "From feathers to frame"]);
      assert.equal(await titles.last().textContent(), "Cloud forest tour");
      assert.equal(await page.getByRole("tab", { name: "Calendar" }).getAttribute("aria-selected"), "true");
      const copy = page.getByRole("button", { name: "Copy YouTube link" });
      await copy.click();
      await page.getByRole("button", { name: "Copied ✓" }).waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "https://www.youtube.com/watch?v=dQw4w9WgXcQ");

      const type = page.getByLabel("Media type", { exact: true });
      await type.selectOption("carousel");
      assert.deepEqual(await titles.allTextContents(), ["From feathers to frame"]);
      const slides = page.getByRole("button", { name: "View slides" });
      await slides.click();
      const dialog = page.getByRole("dialog", { name: "From feathers to frame" });
      await dialog.getByRole("img", { name: "Slide 1 of 2" }).waitFor();
      await dialog.getByRole("button", { name: "Next slide" }).click();
      await dialog.getByRole("img", { name: "Slide 2 of 2" }).waitFor();
      const [download] = await Promise.all([
        page.waitForEvent("download"), dialog.getByRole("button", { name: "Download slide 2" }).click()
      ]);
      assert.equal(download.suggestedFilename(), "CAR-CHOCO-slide-02-second-view.png");
      assert.deepEqual(await fs.readFile(await download.path()), png);
      assert.equal(await dialog.getByRole("checkbox", { name: "Website URL" }).isChecked(), false);
      await dialog.getByRole("checkbox", { name: "Website URL" }).check();
      const [branded] = await Promise.all([
        page.waitForEvent("download"), dialog.getByRole("button", { name: "Download slide 2" }).click()
      ]);
      assert.match(branded.suggestedFilename(), /slide-02-second-view.*\.png$/);
      assert.notDeepEqual(await fs.readFile(await branded.path()), png);
      await dialog.getByRole("button", { name: "Close" }).click();
      assert.equal(await slides.evaluate((element) => element === document.activeElement), true);

      await type.selectOption("reel");
      await search.fill("night walk");
      assert.deepEqual(await titles.allTextContents(), ["Night walk encounters"]);
      assert.equal(await copy.count(), 0);
      await search.fill("hummingbird tour");
      await status.getByText("Showing 12 of 13 published matches.").waitFor();
      await page.getByRole("button", { name: "Show more results" }).click();
      assert.equal(await titles.count(), 13);
      await search.fill("no match");
      await status.getByText("No published media matches this search.").waitFor();
      carouselOffline = true;
      await page.getByRole("button", { name: "Refresh Media Studio" }).click();
      await status.getByText(/Could not load Carousels/).waitFor();
      assert.equal(await page.locator(".publishedSearch").evaluate((section) => section.scrollWidth <= section.clientWidth), true);
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log("Published media search passed in Chromium at desktop and mobile widths.");
  } finally {
    await browser.close();
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
