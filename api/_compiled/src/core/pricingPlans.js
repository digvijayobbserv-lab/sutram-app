                                             

                                                     

                                    
             
                      
               
                    
               
                  
                                 
                                
                            
                                  
                           
                       
                            
                   
                         
                        
                     
 

export const TRIAL_DURATION_DAYS = 14;
export const ANNUAL_DISCOUNT_PCT = 20;
export const APPLICABLE_TAX_DISCLOSURE = 'Prices exclude applicable GST (18%). Annual plans are billed once per year.';

export const PLAN_ACTIVE_CLIENT_LIMITS                                = {
  Trial: 1,
  Starter: 5,
  Growth: 20,
  Scale: 20, // Legacy compatibility alias preserved for existing subscriptions
  Enterprise: 50,
  'Enterprise Plus': null, // Custom capacity (>50 clients)
};

export const PRIMARY_PRICING_PLANS                      = [
  {
    id: 'starter',
    dbPlan: 'Starter',
    code: '01 · FOUNDATION',
    tierLabel: 'Foundation',
    name: 'Starter',
    tagline: 'Build a stronger operational foundation. For growing agencies bringing clients, commitments and execution into one connected workspace.',
    monthlyPriceInr: 14999,
    annualPriceInr: 143990,
    annualDiscountPct: ANNUAL_DISCOUNT_PCT,
    maxActiveClients: 5,
    clientLimitLabel: 'Up to 5 active clients',
    recommended: false,
    ctaLabel: 'Start Free Trial',
    ctaHrefMonthly: '/tool.html?plan=Starter&billing=monthly#/register',
    ctaHrefAnnual: '/tool.html?plan=Starter&billing=annually#/register',
    features: [
      'Client and project management',
      'SOW and deliverable tracking',
      'Task and workflow management',
      'Dependency tracking',
      'Client portal',
      'Standard reporting',
    ],
  },
  {
    id: 'growth',
    dbPlan: 'Growth',
    code: '02 · SCALE',
    tierLabel: 'Recommended Plan',
    name: 'Growth',
    tagline: 'Operate smarter. Deliver at scale. For established agencies improving operational visibility, AI quality assurance and margins across teams.',
    monthlyPriceInr: 44999,
    annualPriceInr: 431990,
    annualDiscountPct: ANNUAL_DISCOUNT_PCT,
    maxActiveClients: 20,
    clientLimitLabel: 'Up to 20 active clients',
    recommended: true,
    recommendedBadge: 'Recommended Plan',
    ctaLabel: 'Start Free Trial',
    ctaHrefMonthly: '/tool.html?plan=Growth&billing=monthly#/register',
    ctaHrefAnnual: '/tool.html?plan=Growth&billing=annually#/register',
    features: [
      'Everything in Starter',
      'Advanced monthly planning',
      'Backlog and closure management',
      'Advanced AI + human quality workflows',
      'Management dashboards',
      'Finance and billing visibility',
      'Expanded intelligence capabilities',
    ],
  },
  {
    id: 'enterprise',
    dbPlan: 'Enterprise',
    code: '03 · ENTERPRISE',
    tierLabel: 'Multi-Department',
    name: 'Enterprise',
    tagline: 'An operating system built around your business. For agencies with complex operations, multiple departments and organizational governance.',
    monthlyPriceInr: 89999,
    annualPriceInr: 863990,
    annualDiscountPct: ANNUAL_DISCOUNT_PCT,
    maxActiveClients: 50,
    clientLimitLabel: 'Up to 50 active clients',
    recommended: false,
    ctaLabel: 'Book a Demo',
    ctaHrefMonthly: '/contact/?interest=book-demo&plan=Enterprise&billing=monthly',
    ctaHrefAnnual: '/contact/?interest=book-demo&plan=Enterprise&billing=annually',
    features: [
      'Everything in Growth',
      'Advanced organizational permissions',
      'Custom workflow configuration',
      'Dedicated onboarding',
      'Custom integration requirements',
      'Enterprise support options',
      'White-label capabilities where available',
    ],
  },
];

export const ENTERPRISE_PLUS_PLAN                    = {
  id: 'enterprise-plus',
  code: '04 · ENTERPRISE PLUS',
  tierLabel: 'Custom Volume',
  name: 'Enterprise Plus',
  tagline: 'For agencies managing more than 50 clients with multi-entity governance, custom SLAs and dedicated deployment options.',
  monthlyPriceInr: null,
  annualPriceInr: null,
  annualDiscountPct: ANNUAL_DISCOUNT_PCT,
  maxActiveClients: null,
  clientLimitLabel: '50+ active clients',
  recommended: false,
  ctaLabel: 'Talk to Sales',
  ctaHrefMonthly: '/contact/?interest=enterprise-plus',
  ctaHrefAnnual: '/contact/?interest=enterprise-plus',
  features: [
    'Unlimited custom active client capacity',
    'Custom multi-agency / holding-company workspaces',
    'Dedicated solution architect & migration',
    'Custom commercial terms & security SLA',
  ],
};

export function formatInrAmount(amount        )         {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function computeAnnualPriceFromMonthly(monthlyPriceInr        , discountPct = ANNUAL_DISCOUNT_PCT)         {
  const exact = PRIMARY_PRICING_PLANS.find((p) => p.monthlyPriceInr === monthlyPriceInr);
  if (exact?.annualPriceInr != null) return exact.annualPriceInr;
  return Math.floor(monthlyPriceInr * 12 * (1 - discountPct / 100));
}

export function getPlanConfig(planName                           )                           {
  const norm = String(planName || '').trim().toLowerCase();
  if (!norm) return null;
  if (norm === 'enterprise plus' || norm === 'enterprise-plus') return ENTERPRISE_PLUS_PLAN;
  if (norm === 'scale') return PRIMARY_PRICING_PLANS[1]; // Preserved legacy alias maps to Growth tier specs
  return PRIMARY_PRICING_PLANS.find((p) => p.name.toLowerCase() === norm || p.id === norm) || null;
}

export function getPlanClientLimit(planName                           )                {
  const key = String(planName || '').trim();
  if (key in PLAN_ACTIVE_CLIENT_LIMITS) return PLAN_ACTIVE_CLIENT_LIMITS[key];
  const cfg = getPlanConfig(key);
  return cfg ? cfg.maxActiveClients : 1;
}

export function formatPlanLimitLabel(planName                           )         {
  if (String(planName || '').trim() === 'Trial') return '1 active client · 14-day free trial';
  const cfg = getPlanConfig(planName);
  if (cfg) return cfg.clientLimitLabel;
  const cap = getPlanClientLimit(planName);
  return cap == null ? 'Custom active clients' : `Up to ${cap} active clients`;
}

export function getPublicPricingPayload() {
  return {
    currency: 'INR',
    trialDays: TRIAL_DURATION_DAYS,
    annualDiscountPct: ANNUAL_DISCOUNT_PCT,
    taxDisclosure: APPLICABLE_TAX_DISCLOSURE,
    plans: PRIMARY_PRICING_PLANS,
    enterprisePlus: ENTERPRISE_PLUS_PLAN,
  };
}


//# sourceURL=src\core\pricingPlans.ts