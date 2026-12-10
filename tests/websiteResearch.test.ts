import test from 'node:test';
import assert from 'node:assert/strict';
import { handleWebsiteResearch, isPublicIp, researchWebsite, validateResearchUrl } from '../server/websiteResearch.ts';

const field = (value: unknown = '', sourceQuote = '', confidence = 'missing') => ({ value, sourceQuote, confidence });
const emptyExtraction = () => ({
  brandName: field(), legalName: field(), industry: field(), description: field(), businessModel: field(),
  services: field([]), administratorName: field(), officialEmail: field(), phone: field(), city: field(),
  state: field(), country: field(), competitors: field([]),
});
const reply = (json: object) => ({
  model: 'test-model',
  stop_reason: 'end_turn',
  content: [{ type: 'text', text: JSON.stringify(json) }],
});

function client(response: object, seen: { params?: Record<string, any> }) {
  return { beta: { messages: { create: async (params: Record<string, any>) => { seen.params = params; return response; } } } } as never;
}

test('public URL validation blocks local, reserved and nonstandard destinations', () => {
  assert.throws(() => validateResearchUrl('http://127.0.0.1'));
  assert.throws(() => validateResearchUrl('http://192.168.1.20'));
  assert.throws(() => validateResearchUrl('http://169.254.169.254/latest/meta-data'));
  assert.throws(() => validateResearchUrl('http://service.internal'));
  assert.throws(() => validateResearchUrl('ftp://example.com'));
  assert.throws(() => validateResearchUrl('https://example.com:8443'));
  assert.equal(validateResearchUrl('https://example.com/about#team').href, 'https://example.com/about');
});

test('IP checks reject private, link-local and documentation ranges', () => {
  for (const address of ['10.0.0.1', '100.64.0.1', '172.16.0.1', '192.0.2.1', '198.51.100.1', '203.0.113.1', '::1', 'fc00::1', 'fe80::1', '2001:db8::1']) {
    assert.equal(isPublicIp(address), false, address);
  }
  assert.equal(isPublicIp('8.8.8.8'), true);
  assert.equal(isPublicIp('2606:4700:4700::1111'), true);
});

test('website research returns only values supported by source quotes', async () => {
  const seen: { params?: Record<string, any> } = {};
  const extraction = emptyExtraction();
  extraction.brandName = field('Acme', 'Acme', 'high');
  extraction.industry = field('SaaS', 'SaaS software for teams', 'high');
  extraction.description = field('SaaS software for teams', 'SaaS software for teams', 'medium');
  extraction.services = field(['SEO'], 'We provide SEO services to growing teams.', 'high');
  extraction.officialEmail = field('invented@example.com', 'Contact us at support@acme.example.', 'high');
  extraction.competitors = field([{ name: 'Rival Inc.', url: 'https://rival.example' }], 'We help teams grow.', 'high');
  const result = await researchWebsite('https://acme.example.com', client(reply(extraction), seen), async () => ({
    url: 'https://acme.example.com/',
    title: 'Acme',
    siteName: 'Acme',
    description: 'SaaS software for teams',
    imageUrl: '',
    text: 'We provide SEO services to growing teams. We help teams grow.',
  }));
  assert.equal(result.research.brandName.value, 'Acme');
  assert.equal(result.research.industry.value, 'SaaS');
  assert.deepEqual(result.research.services.value, ['SEO']);
  assert.equal(result.research.officialEmail.value, null);
  assert.equal(result.research.competitors.value, null);
  assert.match(seen.params!.messages[0].content, /public webpage/);
  assert.doesNotMatch(seen.params!.messages[0].content, /employee directory/);
});

test('website research endpoint rejects malformed requests without fetching', async () => {
  assert.deepEqual(await handleWebsiteResearch({ url: 'http://localhost' }), [400, { error: 'The URL must point to a public website, not a local or reserved hostname.' }]);
  assert.deepEqual(await handleWebsiteResearch(null), [400, { error: 'Send a JSON body with a public website URL.' }]);
});
