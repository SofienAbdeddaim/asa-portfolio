import { expect, test, type Page } from '@playwright/test';
import { expectAccessible } from './a11y';

// Content is fully visible with reduced motion, so contrast is measured on the final colours.
test.use({ reducedMotion: 'reduce' });

const LOCALES = ['en', 'fr', 'ar'] as const;
const PAGES = ['', '/blog', '/blog/hello-world', '/cv', '/match'] as const;

async function open(page: Page, path: string, theme: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((value) => localStorage.setItem('theme', value), theme);
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('main, [role="main"]').first()).toBeVisible();
}

for (const theme of ['light', 'dark'] as const) {
  for (const locale of LOCALES) {
    for (const path of PAGES) {
      test(`${locale}${path || ' home'} has no accessibility violations (${theme})`, async ({
        page,
      }) => {
        await open(page, `/${locale}${path}`, theme);
        await expectAccessible(page, `/${locale}${path} ${theme}`);
      });
    }
  }
}

test('the job offer match result is accessible, in Arabic too', async ({ page }) => {
  for (const [locale, sample, analyze] of [
    ['en', 'Try a sample offer', 'Analyze the offer'],
    ['ar', 'جرّب عرضًا نموذجيًا', 'حلّل العرض'],
  ] as const) {
    await open(page, `/${locale}/match`, 'light');
    await page.getByRole('button', { name: sample }).click();
    await page.getByRole('button', { name: analyze }).click();
    await expect(page.locator('.match-proofs li').first()).toBeVisible();
    await expectAccessible(page, `job offer match result ${locale}`);
  }
});

test('the localized not-found page is accessible', async ({ page }) => {
  await open(page, '/ar/nothing-here', 'light');
  await expectAccessible(page, '404 in Arabic');
});

test('open overlays are accessible: the command palette, the X-ray view, the galaxy and the mobile menu', async ({
  page,
}) => {
  await open(page, '/en', 'light');
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible();
  await expectAccessible(page, 'command palette');

  // The hidden terminal (ADR 23): the same dialog, with a text box and a live log.
  await page.keyboard.type('help');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('log', { name: 'Terminal output' })).toContainText('whoami');
  await expectAccessible(page, 'command palette terminal');
  await page.keyboard.press('Escape');

  // X-ray mode (ADR 26): a dialog with the layers pulled apart and their explanation.
  await page.getByRole('button', { name: 'X-ray: see how this site is built' }).click();
  const xray = page.getByRole('dialog', { name: 'X-ray' });
  await expect(xray).toBeVisible();
  await xray.getByRole('button', { name: 'Design' }).click();
  await expect(xray).toContainText('The layout mirrors itself for Arabic');
  await expectAccessible(page, 'x-ray view');
  await page.keyboard.press('Escape');
  await expect(xray).toBeHidden();

  // Career galaxy (ADR 28): a full-screen dialog, loaded on demand, with its list and detail sheet.
  await page.getByRole('button', { name: 'Explore in 3D' }).click();
  const galaxy = page.getByRole('dialog', { name: 'Career galaxy' });
  await expect(galaxy).toBeVisible();
  await expectAccessible(page, 'career galaxy');
  await galaxy.getByRole('button', { name: 'List' }).click();
  await galaxy.getByRole('navigation', { name: 'List' }).getByRole('button').last().click();
  await expect(galaxy.getByRole('heading', { level: 3 })).toBeFocused();
  await expectAccessible(page, 'career galaxy detail sheet');
  await galaxy.getByRole('button', { name: 'Back to the whole galaxy' }).click();
  await galaxy.getByRole('button', { name: 'Paste a job offer' }).click();
  await galaxy.getByRole('button', { name: 'Try a sample offer' }).click();
  await expectAccessible(page, 'career galaxy offer panel');
  await galaxy.getByRole('button', { name: 'Light up the galaxy' }).click();
  await expect(galaxy.getByText(/missions answer the offer/)).toBeVisible();
  await expectAccessible(page, 'career galaxy lit for an offer');
  await page.keyboard.press('Escape');
  await expect(galaxy).toBeHidden();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /menu/i }).click();
  await expect(page.getByRole('navigation', { name: 'Language' })).toBeVisible();
  await expectAccessible(page, 'mobile menu');
});

test('the audit itself catches problems (so a green run means something)', async ({ page }) => {
  await page.goto('/en');
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<img src="/favicon.ico"><button></button><p style="color:#bbb;background:#fff">Pale text</p>',
    );
  });
  await expect(expectAccessible(page, 'a page with known problems')).rejects.toThrow(
    /image-alt|button-name|color-contrast/,
  );
});

test('the sign-in page is accessible', async ({ page }) => {
  await open(page, '/admin/login', 'light');
  await expectAccessible(page, 'sign-in');
});
