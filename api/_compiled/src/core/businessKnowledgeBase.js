/**
 * src/core/businessKnowledgeBase.ts
 * Central Business Knowledge Base for Sutram's Solution Ecosystem (O+, SCRUB, Reddify, Zedofy).
 * Shared across Growth Intelligence, Ask Sutram, Client Recommendations, Proposals & Report Generation.
 */

                                                                     

                                        
                          
                
                        
                          
                           
                          
                       
                             
 

                                     
             
                          
                   
                
                    
                          
                          
                  
 

                                         
             
                   
                                          
                     
                     
                    
                        
                            
                  
 

                                        
             
                     
                 
                       
                        
                        
                 
                                                                           
 

                                        
                  
                    
                    
                        
 

                                               
                   
                  
                        
                    
                           
                         
                            
                         
                                          
                                  
                              
                                                
                                
                      
     
                                    
                                                
                                         
                                          
 

export function createInitialBusinessKnowledgeBase(
  agencyId        ,
  agencyName = 'Agency',
  existingZedofyOfferings           = [],
)                               {
  const nowIso = new Date().toISOString();
  return {
    agencyId,
    version: 1,
    lastUpdatedAt: nowIso,
    updatedBy: 'System Initialization',
    businessOverview:
      `${agencyName} operates as an integrated Discovery, Demand, and Defence growth partner powered by Sutram — connecting organic search & AI discoverability (O+), community-led validation (Reddify), digital reputation & narrative protection (SCRUB), and verified organizational growth capabilities (Zedofy).`,
    corePhilosophy: 'Discovery, Demand & Defence',
    customerJourney: ['Discovery', 'Visibility', 'Validation', 'Trust', 'Conversion'],
    aiInstructions:
      '1) Ground every recommendation in verified client data and Central Business Knowledge Base context. ' +
      '2) Distinguish O+ (Discovery / Search & AI Visibility), Reddify (Validation / Community Trust), and SCRUB (Defence / Reputation & Positive Perception). ' +
      '3) For Zedofy, reference ONLY offerings explicitly confirmed by Agency Admin in the organizational catalogue/KB—never invent Zedofy structure, pricing, or unverified offerings. ' +
      '4) Never treat missing GA4/GSC/reputation telemetry as evidence of poor performance; flag missing data as Needs Assessment instead.',
    solutionBrands: [
      {
        brand: 'O+',
        title: 'O+ — AI, Search & Organic Growth',
        strategicRole: 'Discovery',
        businessOutcome: 'Search and AI visibility',
        primaryObjective: 'Make brands discoverable, recommendable and authoritative.',
        coreOfferings: [
          'SEO',
          'GEO',
          'AEO',
          'Google AI Overviews',
          'ChatGPT, Gemini and Perplexity visibility',
          'Organic content strategy',
          'Technical SEO',
          'Digital authority building',
          'AI citations and brand mentions',
          'Search and AI visibility tracking',
        ],
        guardrails: [
          'Require GSC/GA4 telemetry verification before asserting technical keyword or conversion gaps.',
        ],
        verifiedFromOrgKb: true,
      },
      {
        brand: 'SCRUB',
        title: 'SCRUB — Digital Reputation & Narrative Management',
        strategicRole: 'Defence',
        businessOutcome: 'Reputation and positive perception',
        primaryObjective: 'Build, strengthen and protect digital reputation.',
        coreOfferings: [
          'Digital reputation audits',
          'Search reputation management',
          'Negative content analysis and mitigation',
          'Positive narrative development',
          'Reputation-focused content strategy',
          'Digital PR and publisher outreach',
          'Brand perception management',
          'Sentiment and narrative monitoring',
        ],
        guardrails: [
          'Strictly ethical and lawful reputation management only—zero fake reviews, astroturfing, or manipulative practices.',
        ],
        verifiedFromOrgKb: true,
      },
      {
        brand: 'Reddify',
        title: 'Reddify — Reddit & Community Intelligence',
        strategicRole: 'Validation',
        businessOutcome: 'Community trust and influence',
        primaryObjective: 'Build community-led discovery, validation and trust.',
        coreOfferings: [
          'Reddit intelligence and research',
          'Subreddit identification',
          'Community-led brand discovery',
          'Reddit content strategy',
          'Thread and comment strategy',
          'Community engagement',
          'Brand narrative development',
          'Reddit visibility monitoring',
        ],
        guardrails: [
          'Non-promotional authentic subreddit participation aligned with community norms and brand compliance.',
        ],
        verifiedFromOrgKb: true,
      },
      {
        brand: 'Zedofy',
        title: 'Zedofy',
        strategicRole: 'Verified Organizational Catalogue',
        businessOutcome: 'Approved expansion capabilities configured by Agency Admin',
        primaryObjective: 'Retrieve verified information strictly from the existing organizational knowledge base.',
        coreOfferings: existingZedofyOfferings,
        guardrails: [
          'Do not invent Zedofy corporate structure, independent offerings, pricing, or relationship with other solution brands.',
          'Propose Zedofy services ONLY when explicitly configured and approved in the organizational catalogue.',
        ],
        verifiedFromOrgKb: existingZedofyOfferings.length > 0,
      },
    ],
    opportunityMappingRules: [
      {
        requirementSignal: 'Limited AI search discoverability',
        recommendedBrand: 'O+',
        recommendedSolution: 'Generative Engine Optimization (GEO) / AEO',
        rationale: 'Brand needs structured entity citations for ChatGPT, Gemini, Perplexity, and Google AI Overviews.',
      },
      {
        requirementSignal: 'Organic search growth opportunity',
        recommendedBrand: 'O+',
        recommendedSolution: 'Search Engine Optimization (SEO)',
        rationale: 'Compounding non-branded category demand capture via technical and organic content authority.',
      },
      {
        requirementSignal: 'Weak community-level brand discovery',
        recommendedBrand: 'Reddify',
        recommendedSolution: 'Reddify Community Strategy & Reddit Intelligence',
        rationale: 'Peer-validated threads and subreddit discovery turn search curiosity into authentic buyer trust.',
      },
      {
        requirementSignal: 'Negative search result perception',
        recommendedBrand: 'SCRUB',
        recommendedSolution: 'Search Reputation Management & Negative Content Mitigation',
        rationale: 'Lawful reputation audits, positive asset amplification, and narrative defence across SERPs.',
      },
      {
        requirementSignal: 'Limited digital authority',
        recommendedBrand: 'O+',
        recommendedSolution: 'Digital Authority Building',
        rationale: 'Credible editorial mentions and third-party corroboration to reinforce search and LLM rankings.',
      },
      {
        requirementSignal: 'Reputation and narrative challenges',
        recommendedBrand: 'SCRUB',
        recommendedSolution: 'Digital Reputation Audits & Positive Narrative Development',
        rationale: 'Protects high-consideration brand perception via sentiment monitoring and digital PR.',
      },
      {
        requirementSignal: 'Integrated discovery and trust requirement',
        recommendedBrand: 'O+ + Reddify + SCRUB',
        recommendedSolution: 'Discovery -> Validation -> Defence Integrated Program',
        rationale: 'Connects full buyer journey: Discovery -> Visibility -> Validation -> Trust -> Conversion.',
      },
    ],
    caseStudies: [],
    supportingDocuments: [],
    conflictFlags: [],
    versionHistory: [
      {
        version: 1,
        updatedAt: nowIso,
        updatedBy: 'System Initialization',
        changeSummary: 'Initialized Central Business Knowledge Base (O+, SCRUB, Reddify, Zedofy guardrails & Discovery-Demand-Defence framework).',
      },
    ],
  };
}

export function extractKeywordsFromText(text        )           {
  const stop = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'will', 'have', 'been', 'are', 'was', 'were', 'not', 'but', 'all', 'can', 'our', 'more', 'use', 'any']);
  const counts = new Map                ();
  const words = String(text || '').toLowerCase().match(/[a-z0-9+_-]{3,}/g) || [];
  for (const w of words) {
    if (stop.has(w) || /^\d+$/.test(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24)
    .map(([w]) => w);
}

/**
 * Checks whether an uploaded KB text or edited catalogue proposal conflicts with
 * an existing approved service classification (e.g., trying to reclassify an O+ service silently).
 * Returns conflict flags instead of overwriting approved classifications.
 */
export function detectKnowledgeCatalogueConflicts(params   
                     
                                 
                                                                                           
 )                          {
  const textLower = String(params.proposedTextOrBrandMap || '').toLowerCase();
  if (!textLower.trim()) return [];
  const flags                          = [];
  const lines = textLower.split(/\r?\n/);

  for (const svc of params.existingCatalogue) {
    if (!svc.active) continue;
    const svcLower = svc.offeringName.toLowerCase();
    const existingBrandLower = svc.parentBrand.toLowerCase();
    for (const line of lines) {
      if (!line.includes(svcLower)) continue;
      const mentionedBrand =
        /\breddify\b/i.test(line) ? 'Reddify'
        : /\bscrub\b/i.test(line) ? 'SCRUB'
        : /\bzedofy\b/i.test(line) ? 'Zedofy'
        : /\bo\+\b|\boplus\b/i.test(line) ? 'O+'
        : '';
      if (mentionedBrand && mentionedBrand.toLowerCase() !== existingBrandLower) {
        flags.push({
          id: `kbc_${Date.now().toString(36)}_${svcLower.replace(/[^a-z0-9]/g, '').slice(0, 12)}`,
          detectedAt: new Date().toISOString(),
          source: params.sourceName,
          offeringName: svc.offeringName,
          existingBrand: svc.parentBrand,
          proposedBrand: mentionedBrand,
          reason: `Uploaded knowledge source (${params.sourceName}) associates "${svc.offeringName}" with ${mentionedBrand}, conflicting with the currently approved ${svc.parentBrand} classification. Existing approved entry preserved for Admin review.`,
          status: 'pending_review',
        });
        break;
      }
    }
  }
  return flags;
}

export function buildKnowledgePromptDigest(kb                              , maxDocChars = 5000)         {
  const brandLines = kb.solutionBrands.map((b) =>
    `${b.title} [${b.strategicRole} -> ${b.businessOutcome}]: Objective: ${b.primaryObjective}. Offerings: ${b.coreOfferings.length ? b.coreOfferings.join(', ') : 'None configured yet (strictly do not invent)'}. Guardrails: ${b.guardrails.join(' ')}`,
  );
  const rules = kb.opportunityMappingRules.map(
    (r) => `- Signal: "${r.requirementSignal}" -> ${r.recommendedBrand} (${r.recommendedSolution}): ${r.rationale}`,
  );
  const docsDigest = kb.supportingDocuments
    .slice(0, 5)
    .map((d) => `[${d.filename} (${d.fileType.toUpperCase()})]: ${d.extractedText.slice(0, Math.floor(maxDocChars / Math.max(1, Math.min(5, kb.supportingDocuments.length))))}`)
    .join('\n');
  const caseStudiesDigest = kb.caseStudies
    .slice(0, 6)
    .map((c) => `- [${c.brand} / ${c.industry}] ${c.title}: ${c.challenge} -> ${c.verifiedOutcome}`)
    .join('\n');

  return [
    `CENTRAL BUSINESS KNOWLEDGE BASE (v${kb.version} · Updated ${kb.lastUpdatedAt.slice(0, 10)})`,
    `Overview: ${kb.businessOverview}`,
    `Philosophy: ${kb.corePhilosophy} | Customer Journey: ${kb.customerJourney.join(' -> ')}`,
    `AI Rules: ${kb.aiInstructions}`,
    '',
    'SOLUTION BRANDS:',
    ...brandLines,
    '',
    'OPPORTUNITY MAPPING RULES:',
    ...rules,
    ...(caseStudiesDigest ? ['', 'VERIFIED CASE STUDIES:', caseStudiesDigest] : []),
    ...(docsDigest ? ['', 'INDEXED ADMIN SUPPORTING DOCUMENTS:', docsDigest] : []),
  ].join('\n');
}


//# sourceURL=src\core\businessKnowledgeBase.ts