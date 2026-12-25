import { test, expect } from "@playwright/test";

test.describe("MaxTube Liquid Glass E2E", () => {
  test("renders WebGL2 Liquid Glass canvas without CSS backdrop-filter", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/");
    await expect(page.locator("canvas")).toHaveCount(1);

    const hasBackdropFilter = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll("[data-glass]"));
      return nodes.some((el) => {
        const s = window.getComputedStyle(el);
        const bf = s.backdropFilter || (s as unknown as { webkitBackdropFilter?: string }).webkitBackdropFilter || "none";
        return bf !== "none" && bf !== "";
      });
    });

    expect(hasBackdropFilter).toBe(false);
    expect(errors).toEqual([]);
  });

  test("toggles dark (#131316) and light (#F4EFE6) modes in Settings", async ({ page }) => {
    await page.goto("/settings/");
    const themeSwitch = page.getByRole("switch").first();
    await expect(themeSwitch).toBeVisible();
    await themeSwitch.click();
    await expect(page.locator("html")).toHaveClass(/light/);
    await themeSwitch.click();
    await expect(page.locator("html")).not.toHaveClass(/light/);
  });

  test("inspects authorized demo URL, enqueues real FFmpeg download, and plays in Library/Player", async ({ page }) => {
    await page.goto("/downloader/?url=maxtube://demo/ambient-pulse-mix");
    await expect(page.getByText(/Midnight Amber/i)).toBeVisible({ timeout: 15_000 });

    const audioTab = page.getByRole("button", { name: /audio/i }).first();
    await audioTab.click();

    const startBtn = page.getByRole("button", { name: /start download/i });
    await startBtn.click();

    await page.goto("/queue/");
    await expect(page.getByText(/Midnight Amber/i).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /play/i }).first()).toBeVisible({ timeout: 35_000 });

    await page.goto("/library/");
    await expect(page.getByText(/Midnight Amber/i).first()).toBeVisible({ timeout: 15_000 });
  });

  test("responsive mobile layout renders without horizontal overflow", async ({ page, isMobile }) => {
    await page.goto("/");
    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth + 2;
    });
    expect(overflow).toBe(false);
    if (isMobile) {
      await expect(page.locator("nav").last()).toBeVisible();
    }
  });
});
