import { test, expect } from '@playwright/test';

test.describe('Onion Wholesale Responsive, Branding & Theme Verification', () => {
  test('Health endpoint responds OK without TradeFlow branding', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.ok()).toBe(true);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.service).not.toContain('TradeFlow');
  });

  test('Login page displays client shop branding, sans-serif font, password toggle, and no public signup', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(page.getByText('Onion Wholesale Merchant')).toBeVisible();
    await expect(page.getByText('Developed by 6th Civilians Corporation')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible();

    // Ensure no TradeFlow or public signup links exist
    await expect(page.getByText('TradeFlow')).toHaveCount(0);
    await expect(page.getByText('Create an account')).toHaveCount(0);

    // Verify sans-serif font is applied (not Times New Roman)
    const fontFamily = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(fontFamily.toLowerCase()).not.toContain('times');

    // Verify password visibility toggle
    const pwdInput = page.getByPlaceholder('Enter your password');
    await expect(pwdInput).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(pwdInput).toHaveAttribute('type', 'text');

    const overflowLight = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowLight).toBe(false);

    // Switch to Dark mode
    await page.getByRole('button', { name: 'Switch theme' }).click();
    await page.getByRole('menuitem', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);

    const overflowDark = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowDark).toBe(false);
    expect(errors).toEqual([]);
  });

  test('Public signup route is disabled and Forgot Password is accessible', async ({ page }) => {
    const signupRes = await page.goto('/signup');
    // Either redirects to /login or returns 404
    expect(signupRes?.url().includes('/login') || signupRes?.status() === 404).toBe(true);

    await page.goto('/forgot-password');
    await expect(page.getByRole('heading', { name: 'Reset Password' })).toBeVisible();
  });
});
