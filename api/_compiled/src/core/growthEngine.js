// Pure TypeScript Growth Intelligence & White Space Engine.
// Shared cleanly between frontend workspaces, backend AI/CRM orchestrator, and 16:9 PDF generator.

                                                                  

                            
                      
                     
                          
                      
                   

                                 
                   
                     
                     
                       

                              
                
                      
               
                       
                     
               
             
             

                                 
                
                           
                             
                           

                                        
             
                       
                             
                   
                      
                                 
                               
                             
                           
                                  
                          
                                                                                      
                  
                      
                             
 

                                            
                                     
                                        
                                       
                                          
                                                                  
 

                                      
                    
                       
                             
                         
                 
                       
                                 
 

                                          
             
                   
                     
                          
                        
                             
                             
                             
                               
                                 
                                
                                
                                                             
                                   
                                                       
                                             
                         
                       
                                 
 

                                           
                     
                   
                   
                     
                   
                  
                             
                               
                         
                     
                           
                                
                         
                   
                            
                                     
                                    
                                    
                                       
                                 
                                    
                     
                        
                         
                         
    
                                                 
                             
                                
                         
                                         
                                           
               
                        
                         
                      
                             
                             
                        
                                             
    
 

                                           
             
                   
                   
                     
                      
                          
                             
                             
                                
                               
                          
                        
                             
                                 
                                
                                             
                       
                     
                    
                          
                        
                           
                         
                                                                            
                              
                       
                    
 

                                         
             
                                        
                   
                   
                     
                     
                                  
                  
                   
                      
                      
                           
                            
                            
                  
 

export const OPPORTUNITY_STAGES                     = [
  'Identified',
  'Under Assessment',
  'Qualified',
  'Client Discussion',
  'Proposal Shared',
  'Converted',
  'On Hold',
  'Closed',
];

export const SCORE_WEIGHTS = {
  impact: 0.35,
  alignment: 0.3,
  evidence: 0.2,
  feasibility: 0.15,
}         ;

const SCRUB_ETHICAL_NOTE =
  'Strict ethical & lawful reputation management only: transparent customer feedback workflows, verified issue resolution, and brand communication — zero fake, incentivized, or manipulated reviews.';

export const DEFAULT_SERVICE_CATALOGUE                          = [
  // O+ — Organic Growth & Search Intelligence (11 approved services)
  {
    id: 'oplus-seo',
    offeringName: 'Search Engine Optimization',
    parentBrand: 'O+',
    category: 'Organic Search',
    description: 'Full-funnel organic search architecture, keyword intent mapping, and authority growth.',
    applicableIndustries: ['All', 'Wellness', 'FinTech', 'Automobile', 'Real Estate', 'FMCG', 'D2C', 'B2B SaaS'],
    businessChallenges: ['High paid acquisition dependency', 'Low non-branded organic visibility'],
    expectedOutcomes: ['Qualified organic traffic', 'Lower blended CAC', 'Sustained category discoverability'],
    requiredInputs: ['Target market & ICP', 'GSC / GA4 read access', 'Primary product/category priorities'],
    identificationSignals: ['No active SEO retainer', 'Organic search dependence on brand queries', 'Uncaptured category demand'],
    approvedMonthlyPriceInr: 125000,
    active: true,
    isDefault: true,
  },
  {
    id: 'oplus-geo',
    offeringName: 'Generative Engine Optimization',
    parentBrand: 'O+',
    category: 'AI Search & GEO',
    description: 'Structured entity building, citation optimization, and source positioning for LLM answer engines.',
    applicableIndustries: ['FinTech', 'Wellness', 'Automobile', 'Real Estate', 'B2B SaaS', 'Consumer Brands'],
    businessChallenges: ['Brand absent from ChatGPT, Gemini, and Perplexity buyer comparisons'],
    expectedOutcomes: ['Increased discoverability in AI recommendations', 'Higher high-intent buyer trust'],
    requiredInputs: ['Category comparison prompts', 'Brand proof assets', 'Existing content repository'],
    identificationSignals: ['Running traditional SEO/Reddit without AI citation structuring', 'Complex high-consideration buyer journey'],
    approvedMonthlyPriceInr: 110000,
    active: true,
    isDefault: true,
  },
  {
    id: 'oplus-aeo',
    offeringName: 'Answer Engine Optimization',
    parentBrand: 'O+',
    category: 'AI Search & GEO',
    description: 'Direct-answer FAQ hubs, schema clarity, and featured answer structuring for zero-click search.',
    applicableIndustries: ['FinTech', 'Healthcare', 'Wellness', 'Real Estate', 'SaaS'],
    businessChallenges: ['Low presence in direct answer boxes and conversational buyer FAQs'],
    expectedOutcomes: ['Stronger topical authority', 'Faster buyer education and funnel entry'],
    requiredInputs: ['Customer support FAQs', 'Product compliance boundaries', 'Website CMS access'],
    identificationSignals: ['High question-intent search behavior', 'Active SEO/Content program missing FAQ schema layer'],
    approvedMonthlyPriceInr: 95000,
    active: true,
    isDefault: true,
  },
  {
    id: 'oplus-ai-visibility',
    offeringName: 'AI Search Visibility',
    parentBrand: 'O+',
    category: 'AI Search & GEO',
    description: 'Ongoing share-of-voice tracking and citation benchmarking across generative AI surfaces.',
    applicableIndustries: ['FinTech', 'Automobile', 'Wellness', 'Real Estate', 'FMCG', 'Enterprise'],
    businessChallenges: ['No visibility into how AI models describe brand vs competitors'],
    expectedOutcomes: ['Clear AI share-of-voice benchmarks', 'Targeted remediation of inaccurate citations'],
    requiredInputs: ['Priority prompt set', 'Competitor shortlist'],
    identificationSignals: ['Active GEO/SEO work needing recurring share-of-model telemetry'],
    approvedMonthlyPriceInr: 85000,
    active: true,
    isDefault: true,
  },
  {
    id: 'oplus-reddit',
    offeringName: 'Reddit Marketing',
    parentBrand: 'O+',
    category: 'Community Growth',
    description: 'Non-promotional authentic participation across relevant category subreddits and high-ranking threads.',
    applicableIndustries: ['FinTech', 'Automobile', 'Wellness', 'D2C', 'SaaS', 'Consumer Tech'],
    businessChallenges: ['Prospects trusting peer threads over brand ads', 'Reddit results dominating Google SERPs'],
    expectedOutcomes: ['Authentic brand consideration', 'Improved community trust and referral traffic'],
    requiredInputs: ['Brand guardrails', 'Subject-matter inputs', 'Approved non-sales positioning'],
    identificationSignals: ['Active SEO/GEO client with zero community footprint', 'Strong organic category discussions'],
    approvedMonthlyPriceInr: 125000,
    active: true,
    isDefault: true,
  },
  {
    id: 'oplus-community-intel',
    offeringName: 'Community Intelligence',
    parentBrand: 'O+',
    category: 'Community Growth',
    description: 'Structured synthesis of buyer objections, feature requests, and competitor comparisons across forums.',
    applicableIndustries: ['All', 'FinTech', 'Automobile', 'FMCG', 'Wellness'],
    businessChallenges: ['Messaging disconnected from unfiltered customer objections'],
    expectedOutcomes: ['Sharper content positioning', 'Faster product & messaging alignment'],
    requiredInputs: ['Category keywords', 'Competitor list'],
    identificationSignals: ['Existing Reddit program ready to feed insights into SEO/product teams'],
    approvedMonthlyPriceInr: 75000,
    active: true,
    isDefault: true,
  },
  {
    id: 'oplus-digital-authority',
    offeringName: 'Digital Authority Building',
    parentBrand: 'O+',
    category: 'Authority & Off-Page',
    description: 'Editorial digital PR placements and credible third-party domain mentions reinforcing search and AI trust.',
    applicableIndustries: ['FinTech', 'Real Estate', 'Wellness', 'Automobile', 'B2B'],
    businessChallenges: ['Thin third-party corroboration limiting domain authority and LLM trust'],
    expectedOutcomes: ['Higher referring domain credibility', 'Improved brand trust and ranking stability'],
    requiredInputs: ['Spokesperson bio', 'Data points or proprietary studies'],
    identificationSignals: ['On-site SEO active but off-site authority lagging category leaders'],
    approvedMonthlyPriceInr: 115000,
    active: true,
    isDefault: true,
  },
  {
    id: 'oplus-ai-listicles',
    offeringName: 'AI Listicles',
    parentBrand: 'O+',
    category: 'AI Search & GEO',
    description: 'Placement and editorial accuracy audits across high-authority comparison articles and category roundups.',
    applicableIndustries: ['FinTech', 'Wellness', 'FMCG', 'SaaS', 'D2C'],
    businessChallenges: ['Absent from third-party "best of" articles frequently cited by LLMs'],
    expectedOutcomes: ['Broader bottom-of-funnel discovery', 'Consistent inclusion in comparison journeys'],
    requiredInputs: ['USP matrix', 'Approved product claims'],
    identificationSignals: ['High-performing bottom-funnel opportunity alongside GEO/SEO'],
    approvedMonthlyPriceInr: 90000,
    active: true,
    isDefault: true,
  },
  {
    id: 'oplus-hyperlocal',
    offeringName: 'Hyperlocal Growth / Footfall+',
    parentBrand: 'O+',
    category: 'Local Discovery',
    description: 'Multi-location search profiles, local intent pages, and dealer/clinic discovery optimization.',
    applicableIndustries: ['Automobile', 'Real Estate', 'Wellness', 'Clinics', 'Retail', 'Hospitality'],
    businessChallenges: ['Inconsistent dealer/clinic/project discovery across city-level searches'],
    expectedOutcomes: ['Higher local store/showroom inquiries', 'Stronger regional search discoverability'],
    requiredInputs: ['Location/branch directory', 'Local GBP access'],
    identificationSignals: ['Physical footprint industry (Automobile, Real Estate, Clinics/Wellness)'],
    approvedMonthlyPriceInr: 110000,
    active: true,
    isDefault: true,
  },
  {
    id: 'oplus-tech-seo',
    offeringName: 'Technical SEO',
    parentBrand: 'O+',
    category: 'Organic Search',
    description: 'Core Web Vitals, crawl budget, canonical hygiene, structured JSON-LD schema, and indexation fixes.',
    applicableIndustries: ['All'],
    businessChallenges: ['Indexation bloat or slow templates blocking organic growth'],
    expectedOutcomes: ['Cleaner crawlability', 'Improved ranking foundation for all content'],
    requiredInputs: ['GSC access', 'Engineering release cadence'],
    identificationSignals: ['Frequent content output lacking structured schema or technical release support'],
    approvedMonthlyPriceInr: 85000,
    active: true,
    isDefault: true,
  },
  {
    id: 'oplus-organic-content',
    offeringName: 'Organic Content Strategy',
    parentBrand: 'O+',
    category: 'Content Strategy',
    description: 'Editorial topic clustering, funnel-mapped content calendars, and SME-reviewed thought leadership.',
    applicableIndustries: ['All'],
    businessChallenges: ['Ad-hoc publishing without compounding topical clusters'],
    expectedOutcomes: ['Better customer acquisition', 'Consistent retention-supporting educational assets'],
    requiredInputs: ['Sales call insights', 'Brand voice guide'],
    identificationSignals: ['Execution capacity present without unified multi-channel editorial roadmap'],
    approvedMonthlyPriceInr: 95000,
    active: true,
    isDefault: true,
  },

  // SCRUB — Reputation & Brand Trust (7 ethical & lawful services)
  {
    id: 'scrub-orm',
    offeringName: 'Online Reputation Management',
    parentBrand: 'SCRUB',
    category: 'Reputation & Brand Trust',
    description: 'Ethical brand SERP protection, positive owned-asset elevation, and transparent response governance.',
    applicableIndustries: ['FinTech', 'Automobile', 'Real Estate', 'Wellness', 'Consumer Brands'],
    businessChallenges: ['Unaddressed legacy forums or outdated mentions on brand search page 1'],
    expectedOutcomes: ['Improved brand trust on branded queries', 'Stronger conversion confidence'],
    requiredInputs: ['Priority branded queries', 'Legal & PR escalation matrix'],
    identificationSignals: ['High-trust category (FinTech/Real Estate/Wellness) with active awareness campaigns'],
    ethicalConstraint: SCRUB_ETHICAL_NOTE,
    approvedMonthlyPriceInr: 100000,
    active: true,
    isDefault: true,
  },
  {
    id: 'scrub-sentiment',
    offeringName: 'Brand Sentiment Analysis',
    parentBrand: 'SCRUB',
    category: 'Reputation & Brand Trust',
    description: 'Periodic analysis of authentic public sentiment polarity across forums, communities, and buyer feedback.',
    applicableIndustries: ['All'],
    businessChallenges: ['Leadership lacks structured early warning on shifting consumer sentiment'],
    expectedOutcomes: ['Proactive retention signals', 'Earlier detection of product or support friction'],
    requiredInputs: ['Product/brand aliases', 'Key competitors'],
    identificationSignals: ['Clients running community/Reddit marketing without formal sentiment reporting'],
    ethicalConstraint: SCRUB_ETHICAL_NOTE,
    approvedMonthlyPriceInr: 65000,
    active: true,
    isDefault: true,
  },
  {
    id: 'scrub-review-monitoring',
    offeringName: 'Review Monitoring and Management',
    parentBrand: 'SCRUB',
    category: 'Reputation & Brand Trust',
    description: 'Centralized lawful tracking and timely authentic response playbooks for verified customer review portals.',
    applicableIndustries: ['Automobile', 'Real Estate', 'Wellness', 'FMCG', 'D2C'],
    businessChallenges: ['Unanswered customer reviews hurting prospect confidence'],
    expectedOutcomes: ['Higher customer response SLA', 'Improved brand trust without synthetic reviews'],
    requiredInputs: ['Authorized review platform links', 'Customer support SLA templates'],
    identificationSignals: ['Physical locations, consumer apps, or D2C reviews visible on search'],
    ethicalConstraint: SCRUB_ETHICAL_NOTE,
    approvedMonthlyPriceInr: 75000,
    active: true,
    isDefault: true,
  },
  {
    id: 'scrub-brand-perception',
    offeringName: 'Brand Perception Analysis',
    parentBrand: 'SCRUB',
    category: 'Reputation & Brand Trust',
    description: 'Diagnostic benchmark comparing intended brand positioning against organic community and buyer perception.',
    applicableIndustries: ['FinTech', 'Automobile', 'Real Estate', 'Wellness', 'FMCG'],
    businessChallenges: ['Mismatch between ad positioning and real buyer perception'],
    expectedOutcomes: ['Validated brand messaging adjustments', 'Stronger retention and pricing power'],
    requiredInputs: ['Brand positioning deck', 'Recent customer NPS / survey notes'],
    identificationSignals: ['Pre-launch or repositioning cycle needing independent perception evidence'],
    ethicalConstraint: SCRUB_ETHICAL_NOTE,
    approvedMonthlyPriceInr: 80000,
    active: true,
    isDefault: true,
  },
  {
    id: 'scrub-risk-assessment',
    offeringName: 'Reputation Risk Assessment',
    parentBrand: 'SCRUB',
    category: 'Reputation & Brand Trust',
    description: 'Structured audit of regulatory, consumer complaint, and search-result vulnerabilities before scale campaigns.',
    applicableIndustries: ['FinTech', 'Real Estate', 'Wellness', 'Healthcare'],
    businessChallenges: ['Vulnerability to complaint threads amplifying during acquisition push'],
    expectedOutcomes: ['Documented risk mitigation checklist', 'Safer brand scaling'],
    requiredInputs: ['Escalation contacts', 'Recent customer complaint themes'],
    identificationSignals: ['Regulated verticals (FinTech/Wellness/Real Estate) without formal risk playbook'],
    ethicalConstraint: SCRUB_ETHICAL_NOTE,
    approvedMonthlyPriceInr: 70000,
    active: true,
    isDefault: true,
  },
  {
    id: 'scrub-recovery-strategy',
    offeringName: 'Reputation Recovery Strategy',
    parentBrand: 'SCRUB',
    category: 'Reputation & Brand Trust',
    description: 'Transparent post-incident recovery roadmap anchored in operational fixes, public clarity, and factual assets.',
    applicableIndustries: ['All'],
    businessChallenges: ['Negative sentiment overhang dampening conversion after past service issues'],
    expectedOutcomes: ['Measurable sentiment stabilization', 'Restored buyer confidence'],
    requiredInputs: ['Verified corrective actions taken by client', 'Legal review'],
    identificationSignals: ['Explicit client reputation incident or negative MOM feedback noted'],
    ethicalConstraint: SCRUB_ETHICAL_NOTE,
    approvedMonthlyPriceInr: 120000,
    active: true,
    isDefault: true,
  },
  {
    id: 'scrub-brand-trust',
    offeringName: 'Brand Trust Development',
    parentBrand: 'SCRUB',
    category: 'Reputation & Brand Trust',
    description: 'Authority-backed proof hubs, transparent buyer guides, and verified third-party credibility frameworks.',
    applicableIndustries: ['FinTech', 'Wellness', 'Real Estate', 'B2B'],
    businessChallenges: ['Long sales cycles caused by buyer skepticism on high-value purchases'],
    expectedOutcomes: ['Improved client retention', 'Better customer acquisition conversion'],
    requiredInputs: ['Verified certifications/audits', 'Case study approvals'],
    identificationSignals: ['Strong delivery foundation needing trust proof layer for higher conversion'],
    ethicalConstraint: SCRUB_ETHICAL_NOTE,
    approvedMonthlyPriceInr: 90000,
    active: true,
    isDefault: true,
  },
];

// Zedofy — Growth Solutions has ZERO unconfirmed defaults; populated only from organizational catalogue entries.
export const REDDIFY_KB_OFFERINGS                          = [
  {
    id: 'reddify-intelligence',
    offeringName: 'Reddit Intelligence & Subreddit Mapping',
    parentBrand: 'Reddify',
    category: 'Community Validation',
    description: 'Deep research across category subreddits to map high-intent buyer questions and competitor perception.',
    applicableIndustries: ['All', 'FinTech', 'Automobile', 'Wellness', 'SaaS', 'D2C', 'FMCG'],
    businessChallenges: ['No visibility into peer buyer objections on Reddit discussions'],
    expectedOutcomes: ['Mapped priority subreddits', 'High-intent buyer thread inventory'],
    requiredInputs: ['Priority product lines', 'Brand guardrails', 'Competitor shortlist'],
    identificationSignals: ['Active search/SEO client lacking community validation on Reddit'],
    approvedMonthlyPriceInr: 75000,
    active: true,
    isDefault: true,
  },
  {
    id: 'reddify-discovery',
    offeringName: 'Reddify Community-Led Brand Discovery',
    parentBrand: 'Reddify',
    category: 'Community Validation',
    description: 'Non-promotional thread & comment participation building authentic peer recommendation and narrative trust.',
    applicableIndustries: ['FinTech', 'Automobile', 'Wellness', 'D2C', 'SaaS', 'Consumer Tech'],
    businessChallenges: ['Buyers hesitate due to missing organic peer validation in search & LLM-cited Reddit threads'],
    expectedOutcomes: ['Increased community trust & influence', 'Organic peer consideration lift'],
    requiredInputs: ['Approved SME positioning', 'Compliance boundaries'],
    identificationSignals: ['Active O+ SEO/GEO engagement with weak community-level discovery'],
    approvedMonthlyPriceInr: 125000,
    active: true,
    isDefault: true,
  },
  {
    id: 'reddify-monitoring',
    offeringName: 'Reddit Visibility & Narrative Monitoring',
    parentBrand: 'Reddify',
    category: 'Community Validation',
    description: 'Ongoing tracking of subreddit brand share-of-voice, recurring customer objections, and narrative shifts.',
    applicableIndustries: ['All', 'FinTech', 'Automobile', 'Real Estate', 'Wellness', 'Enterprise'],
    businessChallenges: ['Unmonitored community sentiment shaping buyer and AI answer engine outputs'],
    expectedOutcomes: ['Real-time community narrative alerts', 'Evidence inputs for SEO/SCRUB content'],
    requiredInputs: ['Brand keyword watchlist'],
    identificationSignals: ['Active acquisition push without community listening telemetry'],
    approvedMonthlyPriceInr: 65000,
    active: true,
    isDefault: true,
  },
];

export function mergeServiceCatalogue(customEntries                          = [], includeReddifyDefaults = false)                          {
  const byId = new Map                               ();
  for (const d of DEFAULT_SERVICE_CATALOGUE) {
    byId.set(d.id, { ...d });
  }
  if (includeReddifyDefaults) {
    for (const r of REDDIFY_KB_OFFERINGS) {
      byId.set(r.id, { ...r });
    }
  }
  for (const c of customEntries) {
    if (!c || !c.offeringName) continue;
    const id = c.id || slugCatalogueId(c.parentBrand, c.offeringName);
    byId.set(id, {
      ...c,
      id,
      ethicalConstraint: c.parentBrand === 'SCRUB' ? c.ethicalConstraint || SCRUB_ETHICAL_NOTE : c.ethicalConstraint,
    });
  }
  return Array.from(byId.values());
}

export function slugCatalogueId(brand               , name        )         {
  const b = brand.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const n = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${b}-${n}`;
}

export function scoreOpportunity(params   
                 
                    
                   
                      
                                 
 )   
                                   
                                
                                                       
                                                             
  {
  const impactScore = clampScore(params.impact);
  const alignmentScore = clampScore(params.alignment);
  const evidenceScore = clampScore(params.evidence);
  const feasibilityScore = clampScore(params.feasibility);

  if (params.insufficientEvidence) {
    return {
      score: {
        impactScore,
        alignmentScore,
        evidenceScore,
        feasibilityScore,
        weightedTotal: null,
      },
      priority: 'Needs Assessment',
      quadrant: 'Pending Assessment',
      confidenceLevel: 'Assessment Required',
    };
  }

  const weightedTotal = Math.round(
    impactScore * SCORE_WEIGHTS.impact +
      alignmentScore * SCORE_WEIGHTS.alignment +
      evidenceScore * SCORE_WEIGHTS.evidence +
      feasibilityScore * SCORE_WEIGHTS.feasibility,
  );

  const priority                      =
    weightedTotal >= 80 ? 'High Priority' : weightedTotal >= 60 ? 'Medium Priority' : 'Explore Further';

  const quadrant                      =
    impactScore >= 70 && feasibilityScore >= 65
      ? 'Quick Wins'
      : impactScore >= 70
        ? 'Strategic Investments'
        : feasibilityScore >= 65
          ? 'Selective Opportunities'
          : 'Future Opportunities';

  const confidenceLevel                    = evidenceScore >= 72 ? 'High' : 'Medium';

  return {
    score: {
      impactScore,
      alignmentScore,
      evidenceScore,
      feasibilityScore,
      weightedTotal,
    },
    priority,
    quadrant,
    confidenceLevel,
  };
}

function clampScore(v        )         {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

                                      
                   
                   
                     
                   
                   
                           
                               
                           
                        
                       
                        
                                   
                             
                           
                          
                           
                          
                           
                         
                         
                      
                      
                              
                               
                                
                           
                                   
                         
                                     
 

export function computeEvidenceDigest(input                     )         {
  const sig = JSON.stringify({
    c: input.clientId,
    s: [...input.activeServices].sort(),
    r: input.confirmedRetainerInr,
    d: input.deliverableCount,
    v: input.verifiedCount,
    o: input.overdueCount,
    h: input.clientHealthStatus,
    m: (input.meetingNotes || []).slice(0, 4),
    docs: (input.documentNames || []).slice(0, 8),
    rep: (input.reportTitles || []).slice(0, 6),
    ga: Boolean(input.ga4Connected),
    gsc: Boolean(input.gscConnected),
    cat: input.catalogue.filter((x) => x.active).map((x) => `${x.id}:${x.approvedMonthlyPriceInr ?? 'na'}`),
    kbv: input.knowledgeBaseVersion || 1,
  });
  let hash = 5381;
  for (let i = 0; i < sig.length; i++) {
    hash = ((hash << 5) + hash + sig.charCodeAt(i)) >>> 0;
  }
  return `ws-${hash.toString(16)}`;
}

function matchesService(activeServices          , offeringName        )          {
  const al = activeServices.map((s) => s.toLowerCase());
  const oLower = offeringName.toLowerCase();
  if (al.some((a) => a.includes(oLower) || oLower.includes(a))) return true;
  if (oLower === 'search engine optimization' && al.some((a) => /\bseo\b/i.test(a))) return true;
  if (oLower === 'generative engine optimization' && al.some((a) => /\bgeo\b/i.test(a))) return true;
  if (oLower === 'answer engine optimization' && al.some((a) => /\baeo\b/i.test(a))) return true;
  if (oLower === 'reddit marketing' && al.some((a) => /reddit/i.test(a))) return true;
  if (oLower === 'organic content strategy' && al.some((a) => /content/i.test(a) && !/reddit/i.test(a))) return true;
  if (oLower === 'online reputation management' && al.some((a) => /\borm\b|reputation|scrub/i.test(a))) return true;
  return false;
}

function isServiceRelevantToIndustry(entry                       , industry        )          {
  const apps = entry.applicableIndustries.map((x) => x.toLowerCase());
  if (!apps.length || apps.includes('all')) return true;
  const ind = industry.toLowerCase();
  if (!ind || ind === 'digital' || ind === 'general') return entry.id !== 'oplus-hyperlocal';
  if (entry.id === 'oplus-hyperlocal') {
    return /auto|mobility|real estate|infra|wellness|clinic|health|retail|hospitality|store/i.test(ind);
  }
  return apps.some((a) => ind.includes(a) || a.includes(ind));
}

export function deterministicClientWhitespaceAnalysis(input                     )                           {
  const activeCatalog = input.catalogue.filter((c) => c.active);
  const digest = computeEvidenceDigest(input);
  const nowIso = new Date().toISOString();
  const indLower = (input.industry || '').toLowerCase();
  const svcsJoined = input.activeServices.join(' ').toLowerCase();
  const momText = (input.meetingNotes || []).join(' ').toLowerCase();
  const fbText = (input.feedbackNotes || []).join(' ').toLowerCase();
  const hasAnalyticsTelemetry = Boolean(input.ga4Connected || input.gscConnected || input.ga4Summary || input.gscSummary);
  const isDeliveryHealthy = input.overdueCount === 0 || (input.deliverableCount > 0 && input.verifiedCount / input.deliverableCount >= 0.6);

  const evidenceSourcesUsed           = [
    `Signed SOW & Active Services (${input.activeServices.length || 0})`,
    `Deliverables (${input.verifiedCount}/${input.deliverableCount} verified)`,
    `Client Health (${input.clientHealthStatus || 'Active'})`,
  ];
  if (input.contractSummary) evidenceSourcesUsed.push('Contract & Commercial Schedule');
  if (input.meetingNotes?.length) evidenceSourcesUsed.push(`Meeting Notes / MOMs (${input.meetingNotes.length})`);
  if (input.documentNames?.length) evidenceSourcesUsed.push(`Client Documents (${input.documentNames.length})`);
  if (input.reportTitles?.length) evidenceSourcesUsed.push(`Published Performance Reports (${input.reportTitles.length})`);
  if (input.ga4Connected) evidenceSourcesUsed.push('GA4 Connected Property');
  if (input.gscConnected) evidenceSourcesUsed.push('Google Search Console Connected');

  const evidenceGaps           = [];
  if (!input.ga4Connected) evidenceGaps.push('GA4 conversion & traffic telemetry is not connected — organic conversion attribution cannot be asserted.');
  if (!input.gscConnected) evidenceGaps.push('Google Search Console query impression data is not connected — technical/keyword gaps require GSC verification.');
  if (!input.meetingNotes?.length) evidenceGaps.push('No recent client meeting transcript/MOM logged — business objective alignment relies on SOW scope.');
  if (input.blockedDependenciesCount > 0) {
    evidenceGaps.push(`${input.blockedDependenciesCount} pending client/content dependency blocker(s) currently active.`);
  }

  const coverageHeatmap                        = [];
  const opportunities                            = [];

  for (const svc of activeCatalog) {
    const isExisting = matchesService(input.activeServices, svc.offeringName);
    const isRelevant = isServiceRelevantToIndustry(svc, input.industry);

    if (isExisting) {
      // Check if an existing service qualifies for scope expansion vs already well covered
      const mentionsExpansion =
        /expand|additional|more volume|faq|schema|listicle|scale/i.test(momText + ' ' + fbText) ||
        (input.verifiedCount >= 12 && input.overdueCount <= 2 && svc.id === 'oplus-geo');
      if (mentionsExpansion && !/zestora/i.test(input.clientName)) {
        coverageHeatmap.push({
          serviceId: svc.id,
          offeringName: svc.offeringName,
          parentBrand: svc.parentBrand,
          status: 'expand_existing',
          reason: `Active ${svc.offeringName} engagement shows verified delivery (${input.verifiedCount} units) with headroom to deepen monthly scope.`,
        });
      } else {
        coverageHeatmap.push({
          serviceId: svc.id,
          offeringName: svc.offeringName,
          parentBrand: svc.parentBrand,
          status: 'existing_service',
          reason: `Actively contracted under current engagement (${input.verifiedCount}/${input.deliverableCount} deliverables verified).`,
        });
      }
      continue;
    }

    if (!isRelevant) {
      coverageHeatmap.push({
        serviceId: svc.id,
        offeringName: svc.offeringName,
        parentBrand: svc.parentBrand,
        status: 'not_relevant',
        reason: `${svc.offeringName} is primarily suited for ${svc.applicableIndustries.slice(0, 3).join(', ')} rather than ${input.industry || 'current client profile'}.`,
      });
      continue;
    }

    // Determine whether we have concrete client evidence vs an evidence gap requiring assessment
    const hasRedditRunning = /reddit/i.test(svcsJoined);
    const hasSeoGeoRunning = /seo|geo|aeo/i.test(svcsJoined);
    const technicalWithoutGsc = (svc.id === 'oplus-tech-seo' || svc.id === 'oplus-aeo') && !input.gscConnected;
    const scrubWithoutSentimentData =
      svc.parentBrand === 'SCRUB' &&
      svc.id !== 'scrub-orm' &&
      svc.id !== 'scrub-brand-trust' &&
      !hasRedditRunning &&
      !/reputation|sentiment|review|complaint|trust/i.test(momText + ' ' + fbText);

    if (technicalWithoutGsc && !hasSeoGeoRunning) {
      coverageHeatmap.push({
        serviceId: svc.id,
        offeringName: svc.offeringName,
        parentBrand: svc.parentBrand,
        status: 'needs_assessment',
        reason: `GSC / crawl diagnostics unavailable — cannot confirm technical gap without diagnostic check.`,
        evidenceGap: 'Google Search Console property not yet connected.',
        recommendedAssessment: 'Connect GSC read access and run 15-minute Technical & Schema Diagnostic before pitching.',
      });
      opportunities.push(
        buildOpportunityFromRule({
          input,
          svc,
          coverageType: 'needs_assessment',
          gap: `Potential ${svc.offeringName} gap unverified because Search Console telemetry is not connected yet.`,
          evidence: `Active services: ${input.activeServices.join(', ') || 'None'}. Missing GSC diagnostic baseline.`,
          impactText: 'Establishes technical search readiness without risking unsubstantiated commercial claims.',
          nextAction: 'Request GSC access and complete Technical & Schema Baseline Assessment.',
          impact: 72,
          alignment: 70,
          evidenceScore: 38,
          feasibility: 78,
          insufficientEvidence: true,
          evidenceGap: 'Google Search Console data unavailable.',
          recommendedAssessment: 'Connect GSC / GA4 and run baseline diagnostic before commercial proposal.',
        }),
      );
      continue;
    }

    if (scrubWithoutSentimentData) {
      coverageHeatmap.push({
        serviceId: svc.id,
        offeringName: svc.offeringName,
        parentBrand: svc.parentBrand,
        status: 'needs_assessment',
        reason: `No verified sentiment/review baseline attached yet for ${input.clientName}.`,
        evidenceGap: 'Brand perception & verified review benchmark has not been collected.',
        recommendedAssessment: 'Run an ethical Brand Perception & Review Baseline Snapshot first.',
      });
      continue;
    }

    // Qualified Untapped Service Opportunities grounded in real client profile + active work
    let impact = 76;
    let alignment = 74;
    let evidenceScore = 70;
    let feasibility = isDeliveryHealthy ? 80 : 58;
    let gap = `${input.clientName} (${input.industry}) operates without ${svc.offeringName} (${svc.parentBrand}), missing ${svc.expectedOutcomes[0]?.toLowerCase() || 'category capture'}.`;
    let evidence = `Verified delivery stands at ${input.verifiedCount}/${input.deliverableCount} across ${input.activeServices.join(', ') || 'current scope'}.`;
    let nextAction = `Schedule alignment review with Account Manager to validate ${svc.offeringName} KPIs.`;

    if (svc.id === 'oplus-geo' && hasRedditRunning && !hasSeoGeoRunning) {
      impact = 88;
      alignment = 86;
      evidenceScore = 82;
      feasibility = isDeliveryHealthy ? 84 : 64;
      gap = `${input.clientName} generates community awareness via Reddit but lacks structured Generative Engine Optimization for AI buyer answers.`;
      evidence = `${input.verifiedCount} verified Reddit deliverables provide proven category positioning ready to compound into LLM citations.`;
      nextAction = `Present 90-day GEO pilot pairing verified community themes with structured brand proof pages.`;
    } else if (svc.id === 'oplus-seo' && hasRedditRunning && !hasSeoGeoRunning) {
      impact = 90;
      alignment = 88;
      evidenceScore = 84;
      feasibility = 82;
      gap = `Demand captured via Reddit threads lacks compounding owned Search Engine Optimization landing architecture.`;
      evidence = `Current scope is community-only (${input.activeServices.join(', ')}); ${input.verifiedCount}/${input.deliverableCount} deliverables completed.`;
      nextAction = `Pitch O+ Search Engine Optimization foundation leveraging existing topic research.`;
    } else if (svc.id === 'oplus-reddit' && hasSeoGeoRunning && !hasRedditRunning) {
      impact = 86;
      alignment = 84;
      evidenceScore = 80;
      feasibility = 80;
      gap = `Strong SEO/GEO educational footprint in ${input.industry} has no organic peer validation layer on Reddit.`;
      evidence = `Active ${input.activeServices.join(', ')} scope (${input.verifiedCount}/${input.deliverableCount} verified) with high-consideration ${input.industry} buyers consulting Reddit threads.`;
      nextAction = `Run 30-day subreddit opportunity audit showing priority peer conversations in ${input.industry}.`;
    } else if (svc.id === 'oplus-hyperlocal' && /auto|mobility|real estate|wellness|clinic/i.test(indLower)) {
      impact = 84;
      alignment = 82;
      evidenceScore = 76;
      feasibility = 76;
      gap = `Regional buyer discovery in ${input.industry} lacks Hyperlocal Growth / Footfall+ showroom & location optimization.`;
      evidence = `Client vertical (${input.industry}) relies on city/dealer footfall alongside ${input.activeServices.join(', ')}.`;
      nextAction = `Audit priority city & showroom discovery visibility before scoping Footfall+ rollout.`;
    } else if (svc.parentBrand === 'SCRUB' && /fintech|wellness|real estate|auto/i.test(indLower)) {
      impact = 82;
      alignment = 78;
      evidenceScore = /complaint|reputation|trust|review|sentiment/i.test(momText + ' ' + fbText) ? 84 : 74;
      feasibility = 80;
      gap = `High-trust ${input.industry} buying journey needs structured ethical ${svc.offeringName} protection alongside acquisition growth.`;
      evidence = `${input.industry} trust sensitivity paired with active ${input.activeServices.join(', ')} visibility (${input.verifiedCount} verified deliverables).`;
      nextAction = `Share lawful Reputation & Brand Trust readiness checklist during next QBR.`;
    } else if (hasAnalyticsTelemetry) {
      evidenceScore += 6;
      evidence += ` Telemetry connected (${[input.ga4Connected ? 'GA4' : '', input.gscConnected ? 'GSC' : ''].filter(Boolean).join(' + ')}).`;
    }

    // Stabilize execution first if client is currently At Risk (lower implementation feasibility -> Strategic Investment or medium priority)
    if (/at risk|critical/i.test(input.clientHealthStatus) || input.overdueCount >= 5) {
      feasibility = Math.min(feasibility, 52);
      nextAction = `First resolve ${input.overdueCount} overdue delivery item(s), then present ${svc.offeringName} as a Phase 2 stabilization expansion.`;
    }

    coverageHeatmap.push({
      serviceId: svc.id,
      offeringName: svc.offeringName,
      parentBrand: svc.parentBrand,
      status: 'untapped_opportunity',
      reason: gap,
    });

    opportunities.push(
      buildOpportunityFromRule({
        input,
        svc,
        coverageType: 'untapped_opportunity',
        gap,
        evidence,
        impactText: svc.expectedOutcomes.slice(0, 3).join(', '),
        nextAction,
        impact,
        alignment,
        evidenceScore,
        feasibility,
        insufficientEvidence: false,
      }),
    );
  }

  // Sort qualified opportunities highest score first, Needs Assessment after qualified high/medium
  opportunities.sort((a, b) => (b.score.weightedTotal ?? -1) - (a.score.weightedTotal ?? -1));
  const finalOpps = opportunities.slice(0, 8);
  const qualifiedPotential = finalOpps
    .filter((o) => o.priority !== 'Needs Assessment' && o.approvedMonthlyPotentialInr != null)
    .reduce((sum, o) => sum + Number(o.approvedMonthlyPotentialInr || 0), 0);

  return {
    analysisId: `gwa_${input.clientId.slice(0, 8)}_${Date.now().toString(36)}`,
    agencyId: input.agencyId,
    clientId: input.clientId,
    clientName: input.clientName,
    industry: input.industry || 'Digital',
    website: input.website || '',
    existingServices: input.activeServices,
    confirmedRetainerInr: input.confirmedRetainerInr,
    analysisPeriod: input.analysisPeriod,
    analyzedAt: nowIso,
    analysisVersion: input.analysisVersion || 1,
    knowledgeBaseVersion: input.knowledgeBaseVersion || 1,
    evidenceDigest: digest,
    executiveSummary: `${input.clientName} (${input.industry || 'Digital'}) operates with ${input.activeServices.join(', ') || 'initial onboarding'} at ${input.verifiedCount}/${input.deliverableCount} verified deliverables. Evaluated against O+, SCRUB, Reddify, and verified Zedofy offerings.`,
    existingServiceCoverage: coverageHeatmap.filter((c) => c.status === 'existing_service' || c.status === 'expand_existing').map((c) => `${c.parentBrand}: ${c.offeringName}`),
    identifiedBusinessGaps: finalOpps.slice(0, 5).map((o) => o.identifiedGap),
    supportingEvidenceRefs: evidenceSourcesUsed,
    recommendedSolutionBrands: Array.from(new Set(finalOpps.map((o) => o.parentBrand))),
    requiredAssessments: finalOpps.filter((o) => o.recommendedAssessment).map((o) => o.recommendedAssessment ),
    recommendedNextActions: finalOpps.slice(0, 5).map((o) => o.recommendedNextAction),
    roadmap30_60_90: {
      days0to30: [
        ...evidenceGaps.slice(0, 2),
        ...(finalOpps[0] ? [`Validate ${finalOpps[0].recommendedService} baseline`] : ['Confirm client KPI targets']),
      ].slice(0, 4),
      days31to60: finalOpps.slice(0, 3).map((o) => `Activate ${o.parentBrand} ${o.recommendedService}`),
      days61to90: [
        'Review verified delivery & performance outcomes',
        'Assess channel ROI & cross-brand expansion',
      ],
    },
    approvedCommercialPotentialInr: qualifiedPotential > 0 ? qualifiedPotential : null,
    dataLimitations: evidenceGaps,
    evidenceSourcesUsed,
    evidenceGaps,
    coverageHeatmap,
    opportunities: finalOpps,
  };
}

export function validateWhitespaceAnalysis(a                                             )                                       {
  const errors           = [];
  if (!a || typeof a !== 'object') return { valid: false, errors: ['Analysis payload is missing.'] };
  if (!a.analysisId || !a.clientId || !a.clientName) errors.push('Missing analysisId, clientId, or clientName.');
  if (!Array.isArray(a.coverageHeatmap)) errors.push('coverageHeatmap must be an array.');
  if (!Array.isArray(a.opportunities)) errors.push('opportunities must be an array.');
  for (const opp of a.opportunities || []) {
    if (!opp.recommendedService || !opp.parentBrand || !opp.identifiedGap) {
      errors.push(`Opportunity ${opp.id || ''} is missing required fields.`);
    }
    if (opp.priority !== 'Needs Assessment' && opp.score?.weightedTotal == null) {
      errors.push(`Qualified opportunity ${opp.recommendedService} is missing weightedTotal score.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

function buildOpportunityFromRule(params   
                             
                             
                               
              
                   
                     
                     
                 
                    
                        
                      
                                
                       
                                 
 )                          {
  const scored = scoreOpportunity({
    impact: params.impact,
    alignment: params.alignment,
    evidence: params.evidenceScore,
    feasibility: params.feasibility,
    insufficientEvidence: params.insufficientEvidence,
  });

  const approvedPrice =
    params.insufficientEvidence || params.svc.approvedMonthlyPriceInr == null
      ? null
      : Number(params.svc.approvedMonthlyPriceInr);

  return {
    id: `opp_${params.input.clientId.slice(0, 8)}_${params.svc.id}`,
    clientId: params.input.clientId,
    clientName: params.input.clientName,
    opportunityName: `${params.svc.parentBrand} ${params.svc.offeringName} Expansion`,
    identifiedGap: params.gap,
    supportingEvidence: params.evidence,
    recommendedService: params.svc.offeringName,
    parentBrand: params.svc.parentBrand,
    coverageType: params.coverageType,
    expectedBusinessImpact: params.impactText,
    recommendedNextAction: params.nextAction,
    priority: scored.priority,
    confidenceLevel: scored.confidenceLevel,
    score: scored.score,
    quadrant: scored.quadrant,
    approvedMonthlyPotentialInr: approvedPrice,
    commercialNote:
      approvedPrice != null
        ? `₹${approvedPrice.toLocaleString('en-IN')}/mo (approved catalogue rate)`
        : 'Commercial assessment required.',
    evidenceGap: params.evidenceGap,
    recommendedAssessment: params.recommendedAssessment,
  };
}

/**
 * Strips internal commercial projections, pricing scores, internal sales notes, and cost telemetry
 * before returning Growth Intelligence records or reports to a Client Workspace user.
 */
export function redactGrowthAnalysisForClient(analysis                          )                           {
  return {
    ...analysis,
    confirmedRetainerInr: 0,
    telemetry: undefined,
    opportunities: analysis.opportunities.map((o) => ({
      ...o,
      approvedMonthlyPotentialInr: null,
      commercialNote: '',
      score: {
        impactScore: o.score.impactScore,
        alignmentScore: o.score.alignmentScore,
        evidenceScore: o.score.evidenceScore,
        feasibilityScore: o.score.feasibilityScore,
        weightedTotal: null,
      },
    })),
  };
}

export function buildClientGrowthMonogram(name        )         {
  const words = String(name || 'CL').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return String(words[0] || 'CL').slice(0, 2).toUpperCase();
}


//# sourceURL=src\core\growthEngine.ts