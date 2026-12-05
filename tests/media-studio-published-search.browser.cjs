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
    ...date, post_id: "reel-history-" + i, activity_name: "Hummingbird tour " + i, instagram_post_id: "historical-" + i,
    youtube_post_id: i < 2 ? "kJ1Ujca8rUY" : ""
  }))
];
const insights = {
  configured: true,
  post_results: [
    { content_id: "CAR-CHOCO", type: "carousel", platform: "Instagram", reach: 125, saves: 11, shares: 2, result_metric: "Reach" },
    { content_id: "reel-1", type: "reel", platform: "Instagram", reach: 250, saves: 3, shares: 1, result_metric: "Reach" },
    { content_id: "reel-2", type: "reel", platform: "Instagram", reach: 900, result_metric: "Reach" },
    { content_id: "CAR-CHOCO", type: "carousel", platform: "Facebook", reach: 100, views: 420, engagements: 8, shares: 2, result_metric: "Unique viewers" },
    { content_id: "reel-1", type: "reel", platform: "Facebook", reach: 0, views: 0, engagements: 16, shares: 5, visibility_available: false },
    { content_id: "reel-1", type: "reel", platform: "YouTube", views: 450, likes: 10, result_metric: "Views", normalized_7d_total: 180 },
    { content_id: "reel-history-0", type: "reel", platform: "Instagram", reach: 100, result_metric: "Reach" },
    { content_id: "reel-history-1", type: "reel", platform: "Instagram", reach: 150, result_metric: "Reach" }
  ]
};

async function run() {
  const executablePath = process.env.MBW_CHROME_PATH;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "http://localhost:4173" });
      let carouselOffline = false;
      let wideReportFinished = false;
      let releaseWideReport;
      let wideReportGate = new Promise((resolve) => { releaseWideReport = resolve; });
      const insightRequests = [];
      await context.route("**/*", async (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname === "/api/admin/reels") return route.fulfill({ json: { reels } });
        if (pathname === "/api/admin/carousels") return route.fulfill(carouselOffline ?
          { status: 503, json: { ok: false } } : { json: { carousels: [carousel] } });
        if (pathname === "/api/admin/media-insights") {
          const period = new URL(route.request().url()).searchParams.get("period");
          insightRequests.push({ period, wideReportFinished });
          if (period === "90d") {
            await wideReportGate;
            wideReportFinished = true;
            return route.fulfill({ json: { configured: false } });
          }
          return route.fulfill({ json: insights });
        }
        if (new URL(route.request().url()).hostname === "i.ytimg.com") return route.fulfill({ contentType: "image/png", body: png });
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
      const reel = page.locator(".publishedResult").filter({ hasText: "Chocó Toucan in Mindo" });
      const tiles = reel.locator(".publishedPrimaryMetric");
      assert.equal(await tiles.count(), 3);
      assert.deepEqual(await tiles.locator("strong").allTextContents(), ["Loading…", "Loading…", "Loading…"]);
      const cards = await page.locator(".publishedResult").evaluateAll((results) =>
        results.map((result) => ({ x: result.offsetLeft, y: result.offsetTop })));
      assert.equal(cards[0].y === cards[1].y, width > 740);
      assert.equal(cards[0].x === cards[1].x, width <= 740);
      assert.equal(await reel.locator("img").getAttribute("src"), "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
      assert((await reel.locator(".publishedResultThumb").boundingBox()).width >= 108);
      assert.deepEqual(await reel.getByRole("button").allTextContents(), ["Preview", "YouTube"]);
      await reel.getByRole("button", { name: "Preview" }).click();
      const reelDialog = page.getByRole("dialog", { name: "Chocó Toucan in Mindo" });
      await reelDialog.locator('iframe[src*="youtube-nocookie.com/embed/dQw4w9WgXcQ"]').waitFor();
      await reelDialog.getByRole("button", { name: "Close" }).click();
      assert.equal(await page.locator("#mediaDetailContent iframe").count(), 0);
      releaseWideReport();

      const basis = page.locator("#publishedSearchBasis");
      await basis.getByText(/3 of 3 with Instagram reach/).waitFor();
      const picks = page.locator("#publishedSearchPicks");
      assert.equal(await picks.locator("article").count(), 1);
      assert.match(await picks.innerText(), /Best to send.*Chocó Toucan in Mindo.*subject appears early/s);
      assert.doesNotMatch(await picks.innerText(), /Cloud forest tour/);
      assert.match(await basis.textContent(), /Analytics coverage: last 28 days/);
      assert.deepEqual(await tiles.locator("strong").allTextContents(), ["250", "No data", "450"]);
      assert.equal(await reel.locator(".publishedPrimaryMetric.isSelected").getAttribute("data-platform"), "instagram");
      assert.equal(await reel.locator(".publishedResultDetails").getAttribute("open"), null);
      assert.equal(await reel.locator(".publishedPlatformMetrics").isVisible(), false);
      await reel.getByText("Performance details", { exact: true }).click();
      assert.equal(await reel.locator(".publishedPlatformMetrics").isVisible(), true);
      assert.equal(await reel.locator(".publishedPlatformMetric").count(), 3);
      assert.match(await reel.locator('.publishedPlatformMetric[data-platform="instagram"]').innerText(), /250 reach.*3 saves.*1 shares/s);
      assert.match(await reel.locator('.publishedPlatformMetric[data-platform="facebook"]').innerText(), /16 engagements.*5 shares/s);
      assert.doesNotMatch(await reel.locator('.publishedPlatformMetric[data-platform="facebook"]').innerText(), /0 media views/);
      assert.deepEqual(insightRequests, [
        { period: "90d", wideReportFinished: false },
        { period: "28d", wideReportFinished: true }
      ]);
      await page.locator("#publishedSearchSort").selectOption("performance");
      assert.deepEqual(await titles.allTextContents(), ["Cloud forest tour", "Chocó Toucan in Mindo", "From feathers to frame"]);
      await page.locator("#publishedSearchPlatform").selectOption("instagram-saves");
      assert.equal(await titles.first().textContent(), "From feathers to frame");
      await page.locator("#publishedSearchPlatform").selectOption("facebook");
      await basis.getByText(/1 of 3 with Facebook media views/).waitFor();
      assert.equal(await titles.first().textContent(), "From feathers to frame");
      await page.locator(".publishedResult").first().getByText("Performance details", { exact: true }).click();
      assert.match(await page.locator(".publishedResult").first().locator('.publishedPlatformMetric[data-platform="facebook"]').innerText(), /420 media views.*100 unique viewers/s);
      await page.locator("#publishedSearchPlatform").selectOption("facebook-engagements");
      await basis.getByText(/2 of 3 with Facebook engagements/).waitFor();
      assert.equal(await titles.first().textContent(), "Chocó Toucan in Mindo");
      await page.locator("#publishedSearchPlatform").selectOption("youtube");
      assert.equal(await titles.first().textContent(), "Chocó Toucan in Mindo");
      assert.equal(await reel.locator(".publishedPrimaryMetric.isSelected > strong").textContent(), "450");
      assert.equal(await reel.locator(".publishedMetric.isSelected").textContent(), "450 views");
      await page.locator("#publishedSearchWindow").selectOption("7d");
      assert.equal(await reel.locator(".publishedMetric.isSelected").textContent(), "180 views · first 7 days");
      assert.equal(await reel.locator(".publishedPrimaryExtra b").textContent(), "180");
      assert.equal(await reel.locator('[data-platform="instagram"] .publishedMetric').first().textContent(), "250 reach");
      await basis.getByText(/1 of 3 with YouTube views.*first 7 days/).waitFor();
      const copy = page.getByRole("button", { name: "Copy YouTube link" });
      await picks.getByRole("button", { name: "Copy YouTube link" }).click();
      await page.locator("#publishedSearchCopyStatus").getByText("YouTube link copied.").waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "https://www.youtube.com/watch?v=dQw4w9WgXcQ");

      const type = page.getByLabel("Media type", { exact: true });
      await type.selectOption("carousel");
      assert.deepEqual(await titles.allTextContents(), ["From feathers to frame"]);
      assert.equal(await picks.getByRole("button", { name: "Preview slides" }).count(), 1);
      assert.match(await page.locator('.publishedPrimaryMetric[data-platform="youtube"]').innerText(), /Not on YouTube/);
      const slides = page.getByRole("button", { name: "View slides", exact: true });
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
      await page.locator("#publishedSearchPlatform").selectOption("instagram");
      assert.match(await picks.innerText(), /Hummingbird tour 1.*Leads 2 comparable matches with 150 Instagram reach/s);
      await page.getByRole("button", { name: "Show more results" }).click();
      assert.equal(await titles.count(), 13);
      await search.fill("no match");
      await status.getByText("No published media matches this search.").waitFor();
      carouselOffline = true;
      await page.getByRole("button", { name: "Refresh Media Studio" }).click();
      await status.getByText(/Could not load Carousels/).waitFor();
      assert.equal(await page.locator(".publishedSearch").evaluate((section) => section.scrollWidth <= section.clientWidth), true);
      carouselOffline = false;
      wideReportGate = new Promise((resolve) => { releaseWideReport = resolve; });
      await page.reload();
      await search.fill("choco toucan");
      await basis.getByText(/Saved report.*Refreshing/).waitFor();
      await status.getByText("Showing 3 of 3 published matches.").waitFor();
      assert.deepEqual(await tiles.locator("strong").allTextContents(), ["250", "No data", "450"]);
      releaseWideReport();
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log("Published media search passed in Chromium at desktop and mobile widths.");
  } finally {
    await browser.close();
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
