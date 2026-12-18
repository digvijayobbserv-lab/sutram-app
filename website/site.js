// Sutram Marketing Website — Purposeful interactions (zero dependencies, CSP-safe)
(() => {
  const header = document.querySelector('.site-header');
  if (header) {
    const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 18);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // Dropdown navigation
  const items = Array.from(document.querySelectorAll('.nav-item'));
  const closeMenus = () => items.forEach((el) => el.setAttribute('data-open', 'false'));
  items.forEach((item) => {
    const trigger = item.querySelector('[data-dropdown]');
    if (!trigger) return;
    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      const open = item.getAttribute('data-open') === 'true';
      closeMenus();
      item.setAttribute('data-open', open ? 'false' : 'true');
      trigger.setAttribute('aria-expanded', open ? 'false' : 'true');
    });
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.nav-item')) closeMenus();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenus();
  });

  // Mobile full-screen menu
  const mobileBtn = document.querySelector('.mobile-toggle');
  const mobileMenu = document.getElementById('mobile-menu');
  if (mobileBtn && mobileMenu) {
    mobileBtn.addEventListener('click', () => {
      const open = mobileMenu.classList.toggle('open');
      mobileBtn.setAttribute('aria-expanded', String(open));
    });
    mobileMenu.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => {
      mobileMenu.classList.remove('open');
      mobileBtn.setAttribute('aria-expanded', 'false');
    }));
  }

  // Connected red thread reveal & lifecycle progress
  const threads = document.querySelectorAll('.thread-path');
  const nodesCanvas = document.querySelector('.nodes-canvas');
  const stages = Array.from(document.querySelectorAll('.lifecycle-stage'));
  const progressBar = document.querySelector('.lifecycle-progress');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        if (entry.target.classList.contains('thread-path')) entry.target.classList.add('drawn');
        if (entry.target.classList.contains('nodes-canvas')) entry.target.classList.add('connected');
        if (entry.target.classList.contains('lifecycle-stage')) {
          stages.forEach((s) => s.classList.remove('active'));
          entry.target.classList.add('active');
          const idx = stages.indexOf(entry.target);
          if (progressBar && stages.length) {
            progressBar.style.height = `${Math.round(((idx + 1) / stages.length) * 100)}%`;
          }
        }
      });
    }, { threshold: 0.35 });
    threads.forEach((t) => io.observe(t));
    if (nodesCanvas) io.observe(nodesCanvas);
    stages.forEach((s) => io.observe(s));
  }

  // Hero layered product tabs
  const heroViews = {
    sow: {
      title: 'SOW Intelligence · Active Commitments',
      kpis: [['Contracted Units', '30 / mo'], ['Verified Delivery', '26 / 30'], ['Billing Readiness', 'Eligible']],
      rows: [
        ['Reddit Threads (5 / mo)', '4 Verified · 1 Client Review', 'ok'],
        ['Reddit Comments (25 / mo)', '22 Verified · 1 QA · 1 Rework', 'red'],
        ['Branded Subreddit Setup', 'Completed & Verified', 'ok'],
      ],
    },
    delivery: {
      title: 'Delivery Tracking · Monthly Cycle',
      kpis: [['Active Projects', '4'], ['On-Time Rate', '92%'], ['Client Approvals', '2 Pending']],
      rows: [
        ['Month 1 Deliverables', '30 / 30 Verified', 'ok'],
        ['Month 2 Deliverables', '26 / 30 Verified (86.7%)', 'ok'],
        ['Backlog Carry-Forward', '0 Unreconciled Units', 'ok'],
      ],
    },
    qa: {
      title: 'Sutram QA · Quality Gate',
      kpis: [['AI Checks Run', '30'], ['Human Approved', '27'], ['Returned for Rework', '1']],
      rows: [
        ['Brand & Disclosure Check', 'Passed · Rule Verified', 'ok'],
        ['Evidence URL Validation', 'Live Proof Attached', 'ok'],
        ['Comment Draft #23', 'Revision Requested by COD', 'red'],
      ],
    },
    portal: {
      title: 'Client Portal · Shared View',
      kpis: [['Project Health', 'On Track'], ['Approved Work', '26 Units'], ['Issued Invoices', '1 Paid · 1 Open']],
      rows: [
        ['Published Monthly Report', 'Shared with Client', 'ok'],
        ['Thread #5 Approval', 'Awaiting Client Sign-Off', 'red'],
        ['Invoice M1 Settlement', 'Partial Receipt Reconciled', 'ok'],
      ],
    },
  };
  document.querySelectorAll('[data-hero-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-hero-tab');
      const data = heroViews[key];
      if (!data) return;
      document.querySelectorAll('[data-hero-tab]').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
      const panel = document.getElementById('hero-ui-body');
      if (!panel) return;
      panel.innerHTML = `<div style="font-size:13px;font-weight:600;margin-bottom:12px">${data.title}</div>
        <div class="ui-kpis">${data.kpis.map(([l, v]) => `<div class="ui-kpi"><small>${l}</small><strong>${v}</strong></div>`).join('')}</div>
        <div class="ui-rows">${data.rows.map(([a, b, tone]) => `<div class="ui-row"><span>${a}</span><span class="ui-status ${tone}">${b}</span></div>`).join('')}</div>`;
    });
  });

  // Sticky AI Intelligence Switcher
  const aiModules = {
    scope: { name: 'Sutram Scope', sub: 'Contract-to-Deliverable Extraction', items: [['Signed Retainer SOW', 'Extracted · 18% GST · Net 30', 'ok'], ['Monthly Deliverables', '5 Threads + 25 Comments', 'ok'], ['Missing Clause Check', 'Commencement Date Confirmed', 'ok']] },
    plan: { name: 'Sutram Plan', sub: 'Capacity-Aware Roadmap Generation', items: [['Department Bandwidth', 'Leave & Holidays Applied', 'ok'], ['Weekly Milestones', '4 Weeks Scheduled', 'ok'], ['Task Dependencies', 'Research → Content → QA → Live', 'ok']] },
    qa: { name: 'Sutram QA', sub: 'Pre-Delivery Quality Evaluation', items: [['SOW & Brief Alignment', 'Score 94 / 100', 'ok'], ['Community Disclosure Rules', 'Compliant', 'ok'], ['Human Reviewer Gate', 'COD Sign-Off Required', 'red']] },
    flow: { name: 'Sutram Flow', sub: 'Bottleneck & Rework Intelligence', items: [['Approval Turnaround', '2 Items Pending Client', 'red'], ['Rework Rate', '3.3% Across Cycle', 'ok'], ['Handover Automation', 'Next Stage Auto-Unlocked', 'ok']] },
    insights: { name: 'Sutram Insights', sub: 'Agency Pulse & Delivery Pulse', items: [['Portfolio Health', 'On Track vs At Risk', 'ok'], ['Verified Delivery', '86.7% Current Period', 'ok'], ['Revenue & Outstanding', 'Reconciled with Receipts', 'ok']] },
    copilot: { name: 'Sutram Copilot', sub: 'Context-Aware Operational Answers', items: [['Query', 'Which deliverables are pending client approval?', 'ok'], ['Source', 'Verified Operational Records', 'ok'], ['Next Action', 'Send reminder for Thread #5', 'red']] },
  };
  document.querySelectorAll('[data-ai-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-ai-key');
      const mod = aiModules[key];
      if (!mod) return;
      document.querySelectorAll('[data-ai-key]').forEach((b) => b.setAttribute('aria-current', String(b === btn)));
      const target = document.getElementById('ai-sticky-body');
      if (!target) return;
      target.innerHTML = `<div style="margin-bottom:14px"><small class="mono" style="color:var(--red)">${mod.sub}</small><h4 style="font-size:20px;margin-top:4px;color:#fff">${mod.name}</h4></div>
        <div class="ui-rows">${mod.items.map(([a, b, tone]) => `<div class="ui-row"><span>${a}</span><span class="ui-status ${tone}">${b}</span></div>`).join('')}</div>`;
    });
  });

  // Role Selector Switcher
  const roleData = {
    leadership: {
      title: 'Founders & Leadership · Agency Pulse',
      sub: 'Portfolio health, team utilization, outstanding receivables and operational risks.',
      kpis: [['Active Clients', 'Portfolio View'], ['Delivery Rate', 'Verified Units'], ['Billing Status', 'Reconciled']],
      rows: [['Client Health Matrix', 'On Track · Needs Attention · At Risk', 'ok'], ['Team Bandwidth', 'Combined Client Capacity', 'ok'], ['Collection Forecast', 'Invoices & Verified TDS', 'ok']],
    },
    am: {
      title: 'Account Managers · Client 360',
      sub: 'Commitments, client approvals, dependencies and meeting MOM in one place.',
      kpis: [['Client Scope', 'SOW Linked'], ['Approvals', 'Tracked'], ['Renewals', 'Pipeline Ready']],
      rows: [['Client Approval Queue', 'Unlock Execution Automatically', 'ok'], ['Blocker Attribution', 'Client-Side vs Internal', 'red'], ['Growth Opportunities', 'Evidence-Backed Proposals', 'ok']],
    },
    pm: {
      title: 'Project Managers · Roadmap & Dependencies',
      sub: 'Coordinate multi-department execution, timelines and handovers.',
      kpis: [['Roadmap', 'Weekly Plan'], ['Dependencies', 'Linked'], ['Leave Conflicts', 'Flagged']],
      rows: [['Task Handovers', 'Research → Content → QA → Live', 'ok'], ['Calendar Exceptions', 'Full / Half-Day Leave Sync', 'ok'], ['Backlog Carry-Forward', 'Period-End Reconciliation', 'ok']],
    },
    exec: {
      title: 'Execution Teams · My Tasks',
      sub: 'Clear priorities, briefs, deadlines and evidence submission.',
      kpis: [['Assigned Work', 'Scoped'], ['Due Today', 'Prioritized'], ['QA Feedback', 'Actionable']],
      rows: [['Task Brief & Guidelines', 'Attached to Every Task', 'ok'], ['Evidence Upload', 'URL, Screenshot or PDF', 'ok'], ['Revision Loop', 'Direct Feedback Trail', 'red']],
    },
    qa: {
      title: 'Quality Teams · QA Centre',
      sub: 'Evaluate submissions against SOW, guidelines and checklists before delivery.',
      kpis: [['AI Pre-Check', 'Enabled'], ['Human Gate', 'Mandatory'], ['Revisions', 'Versioned']],
      rows: [['Service Checklists', 'SEO · Reddit · Content · GEO', 'ok'], ['Independent Review', 'Self-Approval Prevented', 'ok'], ['Return for Rework', 'Routes Back to Owner', 'red']],
    },
    client: {
      title: 'Clients · Dedicated Client Portal',
      sub: 'Transparent view of approved deliverables, reports, approvals and invoices.',
      kpis: [['Approved Work', 'Visible'], ['Pending Sign-Off', '1-Click'], ['Invoices', 'PDF & Status']],
      rows: [['Verified Proof of Work', 'Shared After QA Pass', 'ok'], ['Published Monthly Reports', 'Downloadable', 'ok'], ['Data Isolation', 'Own Projects Only', 'ok']],
    },
  };
  document.querySelectorAll('[data-role-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-role-tab');
      const d = roleData[key];
      if (!d) return;
      document.querySelectorAll('[data-role-tab]').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
      const body = document.getElementById('role-panel-body');
      if (!body) return;
      body.innerHTML = `<div style="margin-bottom:14px"><strong>${d.title}</strong><p style="font-size:13.5px;margin-top:4px">${d.sub}</p></div>
        <div class="ui-kpis">${d.kpis.map(([l, v]) => `<div class="ui-kpi"><small>${l}</small><strong>${v}</strong></div>`).join('')}</div>
        <div class="ui-rows">${d.rows.map(([a, b, tone]) => `<div class="ui-row"><span>${a}</span><span class="ui-status ${tone}">${b}</span></div>`).join('')}</div>`;
    });
  });

  // Pricing page Monthly / Annually billing toggle + Contact page query prefill
  const billingBtns = Array.from(document.querySelectorAll('[data-billing-toggle]'));
  if (billingBtns.length) {
    const prices = Array.from(document.querySelectorAll('[data-plan-price]'));
    const cycles = Array.from(document.querySelectorAll('[data-plan-cycle]'));
    const subnotes = Array.from(document.querySelectorAll('[data-plan-subnote]'));
    const strikes = Array.from(document.querySelectorAll('[data-plan-strike]'));
    const ctas = Array.from(document.querySelectorAll('[data-plan-cta]'));

    const applyBillingInterval = (interval) => {
      const annual = interval === 'annually';
      billingBtns.forEach((b) => {
        const active = b.getAttribute('data-billing-toggle') === interval;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      prices.forEach((el) => {
        el.textContent = el.getAttribute(annual ? 'data-annual' : 'data-monthly') || el.textContent;
      });
      cycles.forEach((el) => {
        el.textContent = annual ? '/ year' : '/ month';
      });
      subnotes.forEach((el) => {
        el.textContent = el.getAttribute(annual ? 'data-annual' : 'data-monthly') || el.textContent;
      });
      strikes.forEach((el) => {
        el.hidden = !annual;
      });
      ctas.forEach((el) => {
        const nextHref = el.getAttribute(annual ? 'data-href-annual' : 'data-href-monthly');
        if (nextHref) el.setAttribute('href', nextHref);
      });
    };

    billingBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        applyBillingInterval(btn.getAttribute('data-billing-toggle') || 'monthly');
      });
    });
    applyBillingInterval('monthly');
  }

  // Contact form handling (uses backend / Netlify if configured, honest status locally)
  const contactForm = document.getElementById('sutram-contact-form');
  if (contactForm) {
    const qs = new URLSearchParams(window.location.search);
    const interestParam = qs.get('interest') || '';
    const planParam = qs.get('plan') || '';
    const billingParam = qs.get('billing') || '';
    const interestEl = document.getElementById('c-interest');
    const msgEl = document.getElementById('c-msg');
    if (interestEl && (interestParam === 'book-demo' || interestParam === 'enterprise-plus')) {
      interestEl.value = interestParam === 'book-demo' ? 'Product Walkthrough' : 'Enterprise Solutions';
    }
    if (msgEl && !msgEl.value && (interestParam === 'book-demo' || interestParam === 'enterprise-plus')) {
      msgEl.value = interestParam === 'enterprise-plus'
        ? 'Interested in Enterprise Plus custom pricing for 50+ active clients.'
        : `Requesting a walkthrough for the ${planParam || 'Enterprise'} plan (${billingParam || 'monthly'} billing).`;
    }
    contactForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const status = document.getElementById('contact-form-status');
      const data = new FormData(contactForm);
      if (data.get('bot-field')) return;
      if (status) { status.hidden = false; status.textContent = 'Submitting your enquiry…'; }
      try {
        const payload = Object.fromEntries(data.entries());
        const res = await fetch('/api/public/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          contactForm.reset();
          if (status) status.innerHTML = '<strong>Thank you for connecting with us.</strong> Your enquiry has been received. Our team will be in touch to discuss your requirements.';
        } else {
          const err = await res.json().catch(() => ({}));
          if (status) status.textContent = err.error || 'Please check your email and message and try again.';
        }
      } catch {
        if (status) status.textContent = 'Unable to reach the form endpoint right now. Please try again shortly.';
      }
    });
  }

  // Embedded 20-second Sutram Process Showcase (no visible timers, auto-pauses out of view)
  const scRoot = document.getElementById('sutram-process-showcase');
  if (scRoot) {
    const TOTAL = 20000;
    const STEP_MS = 4000;
    const tabs = Array.from(scRoot.querySelectorAll('[data-sc-step]'));
    const panels = Array.from(scRoot.querySelectorAll('[data-sc-panel]'));
    const bar = document.getElementById('sc-progress-bar');

    let elapsed = 0;
    let inView = true;
    let lastTick = performance.now();

    function renderStep() {
      const idx = Math.min(4, Math.floor((elapsed % TOTAL) / STEP_MS));
      tabs.forEach((t, i) => t.setAttribute('aria-selected', i === idx ? 'true' : 'false'));
      panels.forEach((p, i) => p.classList.toggle('is-active', i === idx));
      if (bar) bar.style.width = `${Math.min(100, ((elapsed % TOTAL) / TOTAL) * 100)}%`;
    }

    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const idx = Number(tab.getAttribute('data-sc-step') || 0);
        elapsed = idx * STEP_MS;
        renderStep();
      });
    });

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        inView = entries.some((e) => e.isIntersecting);
        lastTick = performance.now();
      }, { threshold: 0.2 });
      io.observe(scRoot);
    }

    setInterval(() => {
      const now = performance.now();
      if (inView && !document.hidden) {
        elapsed = (elapsed + (now - lastTick)) % TOTAL;
        renderStep();
      }
      lastTick = now;
    }, 100);

    renderStep();
  }
})();
