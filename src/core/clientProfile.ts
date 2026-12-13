// Client profile built from a public website, shared by the server and the browser.
import type { Fact } from './contractIntel.ts';

export interface Competitor {
  name: string;
  url: string;
  reason: string;
  sourceUrl: string;
}

export interface ClientProfile {
  business?: import('./businessWebsite.ts').Profile;
  sourceUrl: string;
  fetchedAt: string;
  /** 'ai' when Claude read the page; 'page' when only page metadata and structured data were used. */
  method: 'ai' | 'page';
  model?: string;
  companyName: Fact<string>;
  logoUrl: Fact<string>;
  logoDataUrl?: string;
  overview: Fact<string>;
  industry: Fact<string>;
  productsServices: Fact<string[]>;
  /** Always an inference from the page, never a stated fact; shown as such. */
  targetAudience: Fact<string>;
  email: Fact<string>;
  phone: Fact<string>;
  address: Fact<string>;
  socialLinks: string[];
  competitors: Fact<Competitor[]>;
  notes: string[];
}

export const emptyFact = <T>(): Fact<T> => ({ value: null, sourceQuote: '', confidence: 'missing' });
