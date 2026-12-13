export type ResearchConfidence = 'high' | 'medium' | 'low' | 'missing';

export interface ResearchField<T = string> {
  value: T | null;
  sourceQuote: string;
  confidence: ResearchConfidence;
}

export interface WebsiteResearch {
  business?: import('./businessWebsite.ts').Profile;
  sourceUrl: string;
  fetchedAt: string;
  brandName: ResearchField;
  legalName: ResearchField;
  industry: ResearchField;
  description: ResearchField;
  businessModel: ResearchField;
  services: ResearchField<string[]>;
  administratorName: ResearchField;
  officialEmail: ResearchField;
  phone: ResearchField;
  city: ResearchField;
  state: ResearchField;
  country: ResearchField;
  logoUrl: ResearchField;
  competitors: ResearchField<{ name: string; url: string }[]>;
  logoDataUrl?: string;
}
