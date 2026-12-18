import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ANNUAL_DISCOUNT_PCT,
  APPLICABLE_TAX_DISCLOSURE,
  ENTERPRISE_PLUS_PLAN,
  PLAN_ACTIVE_CLIENT_LIMITS,
  PRIMARY_PRICING_PLANS,
  TRIAL_DURATION_DAYS,
  computeAnnualPriceFromMonthly,
  formatInrAmount,
  getPlanClientLimit,
  getPlanConfig,
  getPublicPricingPayload,
} from '../src/core/pricingPlans.ts';

test('Centralized pricing configuration enforces exact revised rates, 20% annual discount & client limits', () => {
  assert.equal(TRIAL_DURATION_DAYS, 14);
  assert.equal(ANNUAL_DISCOUNT_PCT, 20);
  assert.equal(PRIMARY_PRICING_PLANS.length, 3);

  const starter = getPlanConfig('Starter')!;
  assert.equal(starter.monthlyPriceInr, 14999);
  assert.equal(starter.annualPriceInr, 143990);
  assert.equal(starter.maxActiveClients, 5);
  assert.equal(starter.ctaLabel, 'Start Free Trial');
  assert.equal(computeAnnualPriceFromMonthly(14999), 143990);

  const growth = getPlanConfig('Growth')!;
  assert.equal(growth.monthlyPriceInr, 44999);
  assert.equal(growth.annualPriceInr, 431990);
  assert.equal(growth.maxActiveClients, 20);
  assert.equal(growth.recommended, true);
  assert.equal(growth.recommendedBadge, 'Recommended Plan');
  assert.equal(growth.ctaLabel, 'Start Free Trial');
  assert.equal(computeAnnualPriceFromMonthly(44999), 431990);

  const enterprise = getPlanConfig('Enterprise')!;
  assert.equal(enterprise.monthlyPriceInr, 89999);
  assert.equal(enterprise.annualPriceInr, 863990);
  assert.equal(enterprise.maxActiveClients, 50);
  assert.equal(enterprise.ctaLabel, 'Book a Demo');
  assert.equal(computeAnnualPriceFromMonthly(89999), 863990);

  assert.equal(ENTERPRISE_PLUS_PLAN.name, 'Enterprise Plus');
  assert.equal(ENTERPRISE_PLUS_PLAN.maxActiveClients, null);
  assert.equal(ENTERPRISE_PLUS_PLAN.ctaLabel, 'Talk to Sales');

  assert.equal(getPlanClientLimit('Starter'), 5);
  assert.equal(getPlanClientLimit('Growth'), 20);
  assert.equal(getPlanClientLimit('Enterprise'), 50);
  assert.equal(getPlanClientLimit('Trial'), 1);
  assert.equal(PLAN_ACTIVE_CLIENT_LIMITS['Enterprise Plus'], null);

  assert.equal(formatInrAmount(14999), '₹14,999');
  assert.equal(formatInrAmount(143990), '₹1,43,990');
  assert.equal(formatInrAmount(431990), '₹4,31,990');
  assert.equal(formatInrAmount(863990), '₹8,63,990');

  const pub = getPublicPricingPayload();
  assert.equal(pub.trialDays, 14);
  assert.ok(APPLICABLE_TAX_DISCLOSURE.includes('GST'));
});

test('Website pricing page and interactive toggle match centralized pricing configuration cleanly', () => {
  const html = fs.readFileSync(path.resolve('website/pricing/index.html'), 'utf8');
  const siteJs = fs.readFileSync(path.resolve('website/site.js'), 'utf8');

  // Ensure "Up to ₹" prefix was removed before prices
  assert.ok(!/Up to ₹/i.test(html), 'Old "Up to ₹" wording must not appear before monetary prices');

  // Ensure exact monthly & annual INR prices & client limits are present
  for (const token of [
    '₹14,999',
    '₹1,43,990',
    'Up to 5 active clients',
    '₹44,999',
    '₹4,31,990',
    'Up to 20 active clients',
    'Recommended Plan',
    '₹89,999',
    '₹8,63,990',
    'Up to 50 active clients',
    'Book a Demo',
    'Enterprise Plus',
    'For agencies managing more than 50 clients',
    'Custom pricing',
    'Talk to Sales',
    'Save 20%',
    '14-day free trial',
    'exclude applicable taxes',
  ]) {
    assert.ok(html.includes(token), `Missing required pricing text "${token}" in website/pricing/index.html`);
  }

  // Ensure interactive Monthly/Annually toggle hooks exist in HTML and site.js
  assert.ok(html.includes('data-billing-toggle="monthly"'));
  assert.ok(html.includes('data-billing-toggle="annually"'));
  assert.ok(siteJs.includes('data-billing-toggle'));
  assert.ok(siteJs.includes('data-plan-cta'));
});
