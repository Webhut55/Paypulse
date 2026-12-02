(function() {
  // ==================== SUPABASE CONFIGURATION ====================
  const SUPABASE_URL = 'https://qnpqvuojnzabsdolmtih.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_Dt9F-qpd4N0qqjrlf9fO7w_BiegI7KB';
  const sb = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY) : null;

  const STORAGE_KEY = 'paypulse.saas.v3';
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const PRESETS = [
    ['Jio Recharge', 'Telecom'],
    ['Airtel Recharge', 'Telecom'],
    ['Netflix', 'Entertainment'],
    ['Spotify', 'Entertainment'],
    ['YouTube Premium', 'Entertainment'],
    ['Google One', 'Cloud'],
    ['Gym', 'Health'],
    ['Home / Vehicle EMI', 'Loans']
  ];

  // Plan Entitlements (Free + 3 Paid Plans)
  const PLAN_LIMITS = {
    free:  { label: 'Starter (Free)', maxSubs: 3,        maxVault: 0,        emailAlerts: false, analytics: false, radar: false },
    plus:  { label: 'Plus',           maxSubs: 15,       maxVault: 5,        emailAlerts: true,  analytics: false, radar: false },
    pro:   { label: 'Pro',            maxSubs: Infinity, maxVault: Infinity, emailAlerts: true,  analytics: true,  radar: true  },
    ultra: { label: 'Ultra Family',   maxSubs: Infinity, maxVault: Infinity, emailAlerts: true,  analytics: true,  radar: true  }
  };

  let state = {
    user: null, // { id, name, email, plan: 'free'|'plus'|'pro'|'ultra', isDemo }
    subs: [],
    vault: [],
    activeTab: 'renewals',
    cur: '₹',
    lastAlertKey: ''
  };

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved) state = Object.assign(state, saved);
  } catch (e) {}

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function getPlan() {
    const code = (state.user && state.user.plan && PLAN_LIMITS[state.user.plan]) ? state.user.plan : 'free';
    return Object.assign({ code: code }, PLAN_LIMITS[code]);
  }

  const $ = function(id) { return document.getElementById(id); };

  function showToast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(t._timer);
    t._timer = setTimeout(function() { t.hidden = true; }, 3800);
  }

  function esc(str) {
    return String(str).replace(/[&<>"']/g, function(c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function isoDate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function daysUntil(dateStr) {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const target = new Date(dateStr + 'T00:00:00');
    return Math.round((target - now) / 86400000);
  }

  function formatDisplayDate(dateStr, timeStr) {
    const d = new Date(dateStr + 'T00:00:00');
    const weekday = d.toLocaleDateString('en-US', { weekday: 'short' });
    const datePart = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    let timePart = '';
    if (timeStr) {
      const parts = timeStr.split(':');
      const hh = parseInt(parts[0], 10);
      const mm = parts[1] || '00';
      const ampm = hh >= 12 ? 'PM' : 'AM';
      const h12 = hh % 12 || 12;
      timePart = ' at ' + h12 + ':' + mm + ' ' + ampm;
    }
    return weekday + ', ' + datePart + timePart;
  }

  function nextCycleDate(dateStr, sub) {
    const d = new Date(dateStr + 'T00:00:00');
    if (sub.cyc === 'm') d.setMonth(d.getMonth() + 1);
    else if (sub.cyc === 'q') d.setMonth(d.getMonth() + 3);
    else if (sub.cyc === 'y') d.setFullYear(d.getFullYear() + 1);
    else d.setDate(d.getDate() + (sub.cycle_days || 30));
    return isoDate(d);
  }

  function monthlyCost(sub) {
    const days = sub.cyc === 'm' ? 30.44 : sub.cyc === 'q' ? 91.3 : sub.cyc === 'y' ? 365 : (sub.cycle_days || 30);
    return Number(sub.amount) * 30.44 / days;
  }

  function fmtMoney(n) {
    return state.cur + Math.round(n).toLocaleString(state.cur === '₹' ? 'en-IN' : 'en-US');
  }

  // ==================== VISIBLE PWA INSTALL BUTTON & SERVICE WORKER ====================
  let deferredInstallPrompt = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  // Hide install buttons only if already running inside installed standalone PWA
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone) {
    $('btn-install-app').hidden = true;
    $('btn-install-app-user').hidden = true;
  }

  async function handleInstallClick() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        showToast('PayPulse installed to your home screen!');
        $('btn-install-app').hidden = true;
        $('btn-install-app-user').hidden = true;
      }
      deferredInstallPrompt = null;
    } else {
      $('dlg-install').showModal();
    }
  }

  $('btn-install-app').onclick = handleInstallClick;
  $('btn-install-app-user').onclick = handleInstallClick;
  if ($('btn-hero-install')) $('btn-hero-install').onclick = handleInstallClick;
  if ($('btn-dash-install')) $('btn-dash-install').onclick = handleInstallClick;
  $('btn-close-install').onclick = function() { $('dlg-install').close(); };

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }

  // ==================== DATE SELECTORS SETUP ====================
  function populateDateSelectors(targetDate) {
    const d = targetDate || new Date();
    const mSel = $('f-month');
    const ySel = $('f-year');

    mSel.innerHTML = MONTHS.map(function(m, idx) {
      return '<option value="' + idx + '">' + m + '</option>';
    }).join('');

    const curYear = new Date().getFullYear();
    let yearsHtml = '';
    for (let y = curYear; y <= curYear + 10; y++) {
      yearsHtml += '<option value="' + y + '">' + y + '</option>';
    }
    ySel.innerHTML = yearsHtml;

    mSel.value = String(d.getMonth());
    ySel.value = String(d.getFullYear());
    syncDaysDropdown(d.getDate());
  }

  function syncDaysDropdown(preferredDay) {
    const m = parseInt($('f-month').value, 10);
    const y = parseInt($('f-year').value, 10);
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const dSel = $('f-day');
    let currentVal = preferredDay || parseInt(dSel.value, 10) || 1;
    if (currentVal > daysInMonth) currentVal = daysInMonth;

    let html = '';
    for (let day = 1; day <= daysInMonth; day++) {
      const wd = new Date(y, m, day).toLocaleDateString('en-US', { weekday: 'short' });
      html += '<option value="' + day + '">' + day + ' (' + wd + ')</option>';
    }
    dSel.innerHTML = html;
    dSel.value = String(currentVal);
  }

  $('f-month').onchange = function() { syncDaysDropdown(); };
  $('f-year').onchange = function() { syncDaysDropdown(); };

  // ==================== VIEW ROUTING ====================
  let authMode = 'signup';
  let pendingPlan = 'free';

  function switchView(view) {
    $('view-landing').hidden = view !== 'landing';
    $('view-auth').hidden = view !== 'auth';
    $('view-app').hidden = view !== 'app';

    const loggedIn = !!state.user;
    $('nav-links').hidden = view !== 'landing';
    $('nav-guest-actions').hidden = loggedIn;
    $('nav-user-actions').hidden = !loggedIn;
    $('btn-to-home').textContent = view === 'app' ? 'Home' : 'Dashboard';
    window.scrollTo(0, 0);

    if (view === 'app') renderDashboard();
  }

  function openAuth(mode, planChoice) {
    authMode = mode || 'signup';
    if (planChoice) pendingPlan = planChoice;
    $('tab-signup').classList.toggle('active', authMode === 'signup');
    $('tab-signin').classList.toggle('active', authMode === 'signin');
    $('name-field').hidden = authMode === 'signin';
    $('auth-title').textContent = authMode === 'signup' ? 'Create your PayPulse account' : 'Welcome back';
    $('auth-sub').textContent = authMode === 'signup'
      ? 'Selected plan: ' + PLAN_LIMITS[pendingPlan].label + ' · Syncs across all devices.'
      : 'Sign in to access your PayPulse workspace.';
    $('auth-submit').textContent = authMode === 'signup' ? 'Create account →' : 'Sign in →';
    $('auth-err').textContent = '';
    switchView('auth');
  }

  function seedSampleData() {
    const future = function(n) {
      const d = new Date();
      d.setDate(d.getDate() + n);
      return isoDate(d);
    };
    if (state.subs.length === 0) {
      state.subs = [
        { id: 's1', name: 'Netflix Standard', category: 'Entertainment', amount: 649, prev_amount: 499, cyc: 'm', cycle_name: '', cycle_days: 30, next_renewal_date: future(1), reminder_time: '09:00', reminder_channel: 'both', lead_days: 1, is_trial: false, active: true },
        { id: 's2', name: 'Jio 5G Unlimited', category: 'Telecom', amount: 349, prev_amount: 299, cyc: 'c', cycle_name: '28-Day Pack', cycle_days: 28, next_renewal_date: future(5), reminder_time: '10:30', reminder_channel: 'email', lead_days: 1, is_trial: false, active: true },
        { id: 's3', name: 'Spotify Premium', category: 'Entertainment', amount: 119, prev_amount: 119, cyc: 'm', cycle_name: '', cycle_days: 30, next_renewal_date: future(12), reminder_time: '08:30', reminder_channel: 'app', lead_days: 1, is_trial: false, active: true },
        { id: 's4', name: 'YouTube Premium', category: 'Entertainment', amount: 149, prev_amount: 129, cyc: 'm', cycle_name: '', cycle_days: 30, next_renewal_date: future(19), reminder_time: '09:00', reminder_channel: 'both', lead_days: 2, is_trial: false, active: true }
      ];
    }
    if (state.vault.length === 0) {
      state.vault = [
        { id: 'v1', item_name: 'Samsung Galaxy S24', price: 74999, store_info: 'Amazon #408-1129', expiry_date: future(140), receipt_data: '' },
        { id: 'v2', item_name: 'LG 1.5 Ton Split AC', price: 42500, store_info: 'Reliance Digital #RD-882', expiry_date: future(24), receipt_data: '' }
      ];
    }
  }

  // ==================== SUPABASE DATA SYNC ====================
  async function loadCloudData() {
    if (!sb || !state.user || state.user.isDemo) return;

    // Load user profile plan
    const { data: prof } = await sb
      .from('profiles')
      .select('plan_type, full_name')
      .eq('id', state.user.id)
      .maybeSingle();

    if (prof) {
      if (prof.plan_type && PLAN_LIMITS[prof.plan_type]) state.user.plan = prof.plan_type;
      if (prof.full_name) state.user.name = prof.full_name;
    }

    // Load renewals
    const { data: renData } = await sb
      .from('renewals')
      .select('*')
      .eq('active', true)
      .order('next_renewal_date', { ascending: true });
    if (renData) state.subs = renData;

    // Load warranty vault
    const { data: vaultData } = await sb
      .from('warranties')
      .select('*')
      .order('expiry_date', { ascending: true });
    if (vaultData) state.vault = vaultData;

    persist();
    renderDashboard();
  }

  async function updatePlanInCloud(newPlan) {
    if (!state.user) return;
    state.user.plan = newPlan;
    persist();
    renderDashboard();

    if (sb && !state.user.isDemo) {
      await sb.from('profiles').upsert({
        id: state.user.id,
        email: state.user.email,
        full_name: state.user.name,
        plan_type: newPlan
      });
    }
  }

  // Landing & Navigation Events
  $('nav-logo').onclick = function() { switchView(state.user ? 'app' : 'landing'); };
  $('btn-nav-signin').onclick = function() { openAuth('signin'); };
  $('btn-nav-signup').onclick = function() { openAuth('signup', 'free'); };
  $('btn-hero-signup').onclick = function() { openAuth('signup', 'free'); };
  $('btn-bottom-signup').onclick = function() { openAuth('signup', 'free'); };

  document.querySelectorAll('[data-choose-plan]').forEach(function(btn) {
    btn.onclick = function() {
      const p = btn.getAttribute('data-choose-plan');
      if (state.user) {
        updatePlanInCloud(p);
        switchView('app');
        showToast('Switched to ' + PLAN_LIMITS[p].label + ' plan!');
      } else {
        openAuth('signup', p);
      }
    };
  });

  $('btn-hero-demo').onclick = function() {
    state.user = { id: 'demo', name: 'Demo User', email: 'demo@paypulse.app', plan: 'free', isDemo: true };
    seedSampleData();
    persist();
    switchView('app');
    showToast('Loaded live demo (Starter Free view — click Upgrade to test Pro)');
  };

  $('btn-to-home').onclick = function() {
    switchView($('view-app').hidden ? 'app' : 'landing');
  };

  $('btn-logout').onclick = async function() {
    if (sb && state.user && !state.user.isDemo) {
      await sb.auth.signOut();
    }
    state.user = null;
    state.subs = [];
    state.vault = [];
    persist();
    switchView('landing');
    showToast('Signed out');
  };

  // Auth Events
  $('tab-signup').onclick = function() { openAuth('signup'); };
  $('tab-signin').onclick = function() { openAuth('signin'); };

  $('auth-form').onsubmit = async function(e) {
    e.preventDefault();
    const email = $('a-email').value.trim();
    const password = $('a-pass').value;
    const nameInput = $('a-name').value.trim();
    const submitBtn = $('auth-submit');
    $('auth-err').textContent = '';

    if (!email || !password) {
      $('auth-err').textContent = 'Please fill in all required fields.';
      return;
    }
    if (!sb) {
      $('auth-err').textContent = 'Supabase SDK unavailable. Check internet connection.';
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = authMode === 'signup' ? 'Creating account...' : 'Signing in...';

    try {
      if (authMode === 'signup') {
        const displayName = nameInput || email.split('@')[0];
        const formattedName = displayName.charAt(0).toUpperCase() + displayName.slice(1);
        const { data, error } = await sb.auth.signUp({
          email: email,
          password: password,
          options: { data: { full_name: formattedName, plan_type: pendingPlan } }
        });

        if (error) {
          $('auth-err').textContent = error.message;
          return;
        }
        if (data.user && !data.session) {
          $('auth-err').style.color = 'var(--emerald)';
          $('auth-err').textContent = 'Account created! Please confirm your email link, then sign in.';
          return;
        }

        state.user = {
          id: data.user.id,
          name: formattedName,
          email: data.user.email,
          plan: pendingPlan,
          isDemo: false
        };
        state.subs = [];
        state.vault = [];
        await updatePlanInCloud(pendingPlan);
        switchView('app');
        showToast('Welcome to PayPulse (' + PLAN_LIMITS[pendingPlan].label + ')!');
      } else {
        const { data, error } = await sb.auth.signInWithPassword({ email: email, password: password });
        if (error) {
          $('auth-err').textContent = error.message;
          return;
        }

        const metaName = (data.user.user_metadata && data.user.user_metadata.full_name) || email.split('@')[0];
        const formattedName = metaName.charAt(0).toUpperCase() + metaName.slice(1);

        state.user = {
          id: data.user.id,
          name: formattedName,
          email: data.user.email,
          plan: 'free',
          isDemo: false
        };
        state.subs = [];
        state.vault = [];
        persist();
        switchView('app');
        await loadCloudData();
        showToast('Welcome back, ' + state.user.name + '!');
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = authMode === 'signup' ? 'Create account →' : 'Sign in →';
    }
  };

  $('btn-instant-demo').onclick = function() {
    state.user = { id: 'demo', name: 'Aman', email: 'aman@paypulse.app', plan: 'free', isDemo: true };
    seedSampleData();
    persist();
    switchView('app');
  };

  // ==================== PRICE-HIKE & DUPLICATE OVERLAP RADAR ====================
  function computeRadarFindings(activeSubs) {
    const findings = [];
    let annualSavings = 0;

    // 1. Detect Price Hikes
    activeSubs.forEach(function(s) {
      const prev = Number(s.prev_amount || 0);
      const curr = Number(s.amount || 0);
      if (prev > 0 && curr > prev) {
        const diff = curr - prev;
        const pct = Math.round((diff / prev) * 100);
        const yearlyExtra = Math.round((monthlyCost(s) - (prev * (monthlyCost(s) / curr))) * 12);
        annualSavings += Math.max(0, yearlyExtra);
        findings.push({
          type: 'hike',
          title: s.name + ' increased price by +' + pct + '%',
          detail: 'Jumped from ' + fmtMoney(prev) + ' to ' + fmtMoney(curr) + ' (+' + fmtMoney(diff) + '/cycle · ~' + fmtMoney(yearlyExtra) + '/yr extra).',
          saving: yearlyExtra
        });
      }
    });

    // 2. Detect Category Overlaps (e.g., multiple Entertainment or Cloud subscriptions)
    const byCat = {};
    activeSubs.forEach(function(s) {
      if (!byCat[s.category]) byCat[s.category] = [];
      byCat[s.category].push(s);
    });

    Object.keys(byCat).forEach(function(cat) {
      if (cat !== 'Telecom' && cat !== 'Loans' && byCat[cat].length >= 2) {
        const items = byCat[cat].slice().sort(function(a, b) { return monthlyCost(a) - monthlyCost(b); });
        const cheapest = items[0];
        const yearlySave = Math.round(monthlyCost(cheapest) * 12);
        annualSavings += yearlySave;
        findings.push({
          type: 'overlap',
          title: 'Overlapping ' + cat + ' plans (' + items.length + ' active)',
          detail: items.map(function(x) { return x.name; }).join(', ') + '. Pausing ' + cheapest.name + ' saves ' + fmtMoney(yearlySave) + '/yr.',
          saving: yearlySave
        });
      }
    });

    return { findings: findings, annualSavings: annualSavings };
  }

  // ==================== SERVICE TABS SWITCHING ====================
  document.querySelectorAll('[data-srv]').forEach(function(tab) {
    tab.onclick = function() {
      state.activeTab = tab.getAttribute('data-srv');
      document.querySelectorAll('[data-srv]').forEach(function(t) {
        t.classList.toggle('active', t.getAttribute('data-srv') === state.activeTab);
      });
      $('pane-renewals').hidden = state.activeTab !== 'renewals';
      $('pane-vault').hidden = state.activeTab !== 'vault';
      $('pane-radar').hidden = state.activeTab !== 'radar';

      const addBtn = $('btn-add-primary');
      if (state.activeTab === 'vault') {
        addBtn.textContent = '+ Add receipt';
        addBtn.hidden = false;
      } else if (state.activeTab === 'radar') {
        addBtn.hidden = true;
      } else {
        addBtn.textContent = '+ Add renewal';
        addBtn.hidden = false;
      }
    };
  });

  $('btn-add-primary').onclick = function() {
    if (state.activeTab === 'vault') openVaultModal();
    else openAddModal();
  };

  // ==================== DASHBOARD RENDERING ====================
  function buildMailtoLink(sub) {
    const toEmail = (state.user && state.user.email) ? state.user.email : '';
    const niceDate = formatDisplayDate(sub.next_renewal_date, sub.reminder_time);
    const subject = 'PayPulse Reminder: ' + sub.name + ' (' + fmtMoney(sub.amount) + ') due soon';
    const body =
      'Hello ' + (state.user ? state.user.name : '') + ',

' +
      'Scheduled PayPulse Renewal Alert:
' +
      '• Service: ' + sub.name + '
' +
      '• Amount: ' + fmtMoney(sub.amount) + '
' +
      '• Due Date & Time: ' + niceDate + '

' +
      'Open PayPulse to mark this renewal as paid.';
    return 'mailto:' + encodeURIComponent(toEmail) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  }

  function renderDashboard() {
    if (!state.user) return;
    const plan = getPlan();
    const activeSubs = state.subs
      .filter(function(x) { return x.active; })
      .sort(function(a, b) {
        const da = a.next_renewal_date + 'T' + (a.reminder_time || '09:00');
        const db = b.next_renewal_date + 'T' + (b.reminder_time || '09:00');
        return da < db ? -1 : 1;
      });

    const radar = computeRadarFindings(activeSubs);

    $('user-greeting').textContent = 'Hi, ' + state.user.name;
    const limitLabel = plan.maxSubs === Infinity ? 'UNLIMITED' : activeSubs.length + '/' + plan.maxSubs;
    $('plan-badge').textContent = plan.label + ' · ' + limitLabel;
    $('btn-currency').textContent = state.cur + ' → ' + (state.cur === '₹' ? '$' : '₹');
    $('btn-open-upgrade').textContent = plan.code === 'ultra' ? 'Max Plan ✓' : 'Upgrade';

    const moTotal = activeSubs.reduce(function(sum, s) { return sum + monthlyCost(s); }, 0);
    $('stat-mo').textContent = fmtMoney(moTotal);
    $('stat-yr').textContent = fmtMoney(moTotal * 12);
    $('stat-cnt').textContent = activeSubs.length;
    $('stat-war').textContent = state.vault.length;
    $('stat-sav').textContent = fmtMoney(radar.annualSavings) + '/yr';

    $('cnt-tab-ren').textContent = activeSubs.length;
    $('cnt-tab-val').textContent = state.vault.length;
    $('cnt-tab-rad').textContent = radar.findings.length;

    // 1. Render Renewals Tab
    if (!activeSubs.length) {
      $('sub-list').innerHTML =
        '<div class="empty-box">' +
        '<h3 style="margin:0 0 6px">No renewals scheduled yet</h3>' +
        '<p style="margin:0 0 16px;color:var(--ink-soft);font-size:0.9rem">Add your first mobile recharge, OTT plan, or custom-named billing cycle.</p>' +
        '<button class="btn btn-primary btn-sm" id="btn-empty-add">+ Add first renewal</button></div>';
      $('btn-empty-add').onclick = openAddModal;
    } else {
      const cycleNames = { m: 'per month', q: 'per quarter', y: 'per year' };
      const channelLabels = { both: 'Email & In-App', email: 'Email', app: 'In-App' };

      $('sub-list').innerHTML = activeSubs.map(function(s) {
        const d = daysUntil(s.next_renewal_date);
        const cls = d <= 2 ? 'urgent' : d <= 7 ? 'warn' : '';
        const label = d < 0 ? 'overdue' : d === 0 ? 'today' : d === 1 ? 'day' : 'days';
        const cycText = s.cyc === 'c'
          ? (s.cycle_name ? esc(s.cycle_name) + ' (' + s.cycle_days + 'd)' : 'every ' + s.cycle_days + ' days')
          : cycleNames[s.cyc];
        const niceDateTime = formatDisplayDate(s.next_renewal_date, s.reminder_time || '09:00');
        const ch = s.reminder_channel || 'both';
        const chLabel = channelLabels[ch] || 'Email & In-App';
        const hasHike = Number(s.prev_amount || 0) > 0 && Number(s.amount) > Number(s.prev_amount);

        const emailAction = plan.emailAlerts
          ? '<a class="btn btn-sm" href="' + buildMailtoLink(s) + '">Email Alert</a>'
          : '<button class="btn btn-sm" data-act="upgrade" title="Upgrade to Plus or Pro for Email Alerts">🔒 Email</button>';

        return '<article class="sub-card">' +
          '<div class="days-tile ' + cls + '"><b>' + (d < 0 ? '!' : d) + '</b><span>' + label + '</span></div>' +
          '<div class="sub-info">' +
            '<h3>' + esc(s.name) +
              (s.is_trial ? '<span class="trial-tag">FREE TRIAL</span>' : '') +
              (hasHike ? '<span class="hike-tag">PRICE HIKE</span>' : '') +
            '</h3>' +
            '<div class="sub-meta"><strong>' + fmtMoney(s.amount) + '</strong> · ' + cycText + ' · ' + esc(s.category) + '</div>' +
            '<div class="sub-meta">Due: ' + niceDateTime + '</div>' +
            '<div class="rem-badge">🔔 ' + chLabel + '</div>' +
          '</div>' +
          '<div class="sub-acts">' +
            '<button class="btn btn-primary btn-sm" data-act="paid" data-id="' + esc(s.id) + '">Paid</button>' +
            emailAction +
            '<button class="btn btn-sm" data-act="del" data-id="' + esc(s.id) + '" aria-label="Delete">✕</button>' +
          '</div>' +
        '</article>';
      }).join('');
    }

    // Category Spend Analytics (Locked on Free & Plus, Unlocked on Pro & Ultra)
    const catTotals = {};
    activeSubs.forEach(function(s) {
      catTotals[s.category] = (catTotals[s.category] || 0) + monthlyCost(s);
    });
    const cats = Object.keys(catTotals).sort(function(a, b) { return catTotals[b] - catTotals[a]; });
    const maxCat = catTotals[cats[0]] || 1;
    const barsHtml = cats.length
      ? cats.map(function(c) {
          const pct = Math.max(6, Math.round((catTotals[c] / maxCat) * 100));
          return '<div class="bar-row"><span>' + esc(c) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + pct + '%"></div></div><span style="text-align:right">' + fmtMoney(catTotals[c]) + '</span></div>';
        }).join('')
      : '<div class="bar-row"><span>Entertainment</span><div class="bar-track"><div class="bar-fill" style="width:100%"></div></div><span style="text-align:right">' + state.cur + '917</span></div>' +
        '<div class="bar-row"><span>Telecom</span><div class="bar-track"><div class="bar-fill" style="width:42%"></div></div><span style="text-align:right">' + state.cur + '380</span></div>';

    $('analytics-sec').innerHTML =
      '<h2>Monthly Spend by Category <span class="plan-badge">PRO FEATURE</span></h2>' +
      '<div class="' + (plan.analytics ? '' : 'blur-lock') + '">' + barsHtml + '</div>' +
      (plan.analytics ? '' : '<div class="lock-overlay"><strong>Unlock full category spend analytics</strong><button class="btn btn-primary btn-sm" data-act="upgrade">Upgrade to Pro (₹129/mo)</button></div>');

    // 2. Render Warranty & Receipt Vault Tab
    if (plan.maxVault === 0) {
      $('vault-list').innerHTML =
        '<div class="panel-box">' +
        '<h2>🧾 Bill & Warranty Receipt Vault <span class="plan-badge">PLUS / PRO</span></h2>' +
        '<div class="blur-lock">' +
          '<div class="sub-card"><div class="days-tile"><b>140</b><span>days left</span></div><div class="sub-info"><h3>Samsung Galaxy S24</h3><div class="sub-meta">₹74,999 · Invoice #408-1129</div></div></div>' +
          '<div class="sub-card"><div class="days-tile warn"><b>24</b><span>days left</span></div><div class="sub-info"><h3>LG 1.5 Ton Split AC</h3><div class="sub-meta">₹42,500 · Reliance Digital</div></div></div>' +
        '</div>' +
        '<div class="lock-overlay">' +
          '<strong>Never lose a phone, laptop, or appliance warranty claim again</strong>' +
          '<span style="font-size:0.84rem;color:var(--ink-soft)">Store purchase receipts & get expiry alerts starting at ₹49/mo.</span>' +
          '<button class="btn btn-primary btn-sm" data-act="upgrade">Unlock Warranty Vault</button>' +
        '</div></div>';
    } else if (!state.vault.length) {
      $('vault-list').innerHTML =
        '<div class="empty-box">' +
        '<h3 style="margin:0 0 6px">Your Warranty & Receipt Vault is empty</h3>' +
        '<p style="margin:0 0 16px;color:var(--ink-soft);font-size:0.9rem">Save invoices and warranty expiry dates for electronics, appliances, or insurance.</p>' +
        '<button class="btn btn-primary btn-sm" id="btn-empty-vault">+ Add first warranty receipt</button></div>';
      $('btn-empty-vault').onclick = openVaultModal;
    } else {
      $('vault-list').innerHTML = state.vault.map(function(v) {
        const d = daysUntil(v.expiry_date);
        const cls = d <= 15 ? 'urgent' : d <= 45 ? 'warn' : '';
        const label = d < 0 ? 'expired' : d === 0 ? 'today' : 'days left';
        return '<article class="sub-card">' +
          '<div class="days-tile ' + cls + '"><b>' + (d < 0 ? '!' : d) + '</b><span>' + label + '</span></div>' +
          '<div class="sub-info">' +
            '<h3>' + esc(v.item_name) + '</h3>' +
            '<div class="sub-meta">Value: <strong>' + fmtMoney(v.price || 0) + '</strong>' + (v.store_info ? ' · ' + esc(v.store_info) : '') + '</div>' +
            '<div class="sub-meta">Warranty expires: ' + formatDisplayDate(v.expiry_date, '') + '</div>' +
            (v.receipt_data ? '<div class="rem-badge">📎 Receipt Attached</div>' : '') +
          '</div>' +
          '<div class="sub-acts">' +
            (v.receipt_data ? '<a class="btn btn-sm" href="' + v.receipt_data + '" download="receipt-' + esc(v.item_name) + '.jpg">View Receipt</a>' : '') +
            '<button class="btn btn-sm" data-vdel="' + esc(v.id) + '">✕</button>' +
          '</div>' +
        '</article>';
      }).join('');
    }

    // 3. Render Price-Hike & Duplicate Radar Tab
    const radarBody = radar.findings.length
      ? radar.findings.map(function(f) {
          return '<div class="radar-item ' + (f.type === 'overlap' ? 'info' : '') + '">' +
            '<div><strong>' + (f.type === 'hike' ? '📈 ' : '🔁 ') + esc(f.title) + '</strong>' +
            '<div style="font-size:0.84rem;color:var(--ink-soft);margin-top:2px">' + esc(f.detail) + '</div></div>' +
            '<strong style="white-space:nowrap;color:var(--red)">Save ' + fmtMoney(f.saving) + '/yr</strong>' +
          '</div>';
        }).join('')
      : '<p style="margin:0;color:var(--ink-soft);font-size:0.9rem">No price hikes or duplicate subscriptions detected right now.</p>';

    $('radar-sec').innerHTML =
      '<div class="panel-box">' +
      '<h2>📡 Price-Hike & Overlap Radar <span class="plan-badge">PRO / ULTRA</span></h2>' +
      '<div class="' + (plan.radar ? '' : 'blur-lock') + '">' + radarBody + '</div>' +
      (plan.radar ? '' : '<div class="lock-overlay">' +
        '<strong>' + (radar.findings.length ? radar.findings.length + ' money-saving alert(s) detected!' : 'Detect hidden price hikes & duplicate plans') + '</strong>' +
        '<span style="font-size:0.84rem;color:var(--ink-soft)">Upgrade to Pro to inspect exact savings opportunities.</span>' +
        '<button class="btn btn-primary btn-sm" data-act="upgrade">Unlock Radar (₹129/mo)</button>' +
      '</div>') +
      '</div>';

    persist();
  }

  // ==================== ADD RENEWAL MODAL (WITH CUSTOM CYCLE NAME) ====================
  let selectedCategory = 'Other';
  $('preset-chips').innerHTML = PRESETS.map(function(p, idx) {
    return '<button type="button" class="chip" data-preset="' + idx + '">' + p[0] + '</button>';
  }).join('');

  $('preset-chips').onclick = function(e) {
    const idx = e.target.getAttribute('data-preset');
    if (idx === null) return;
    $('f-name').value = PRESETS[idx][0];
    selectedCategory = PRESETS[idx][1];
    $('f-amt').focus();
  };

  $('f-cyc').onchange = function() {
    $('custom-days-wrap').hidden = this.value !== 'c';
    if (this.value === 'c') $('f-cyc-name').focus();
  };

  function openAddModal() {
    const plan = getPlan();
    const activeCount = state.subs.filter(function(x) { return x.active; }).length;
    if (activeCount >= plan.maxSubs) {
      $('dlg-upgrade').showModal();
      showToast('You reached the ' + plan.maxSubs + '-item limit on ' + plan.label);
      return;
    }

    $('f-name').value = '';
    $('f-amt').value = '';
    $('f-prev-amt').value = '';
    $('f-cyc').value = 'm';
    $('f-cyc-name').value = '';
    $('custom-days-wrap').hidden = true;
    $('f-trial').checked = false;
    $('f-time').value = '09:00';
    $('f-lead').value = '1';
    document.querySelector('input[name="rem-channel"][value="' + (plan.emailAlerts ? 'both' : 'app') + '"]').checked = true;
    $('form-err').textContent = '';
    selectedCategory = 'Other';

    const nextMonth = new Date();
    nextMonth.setDate(nextMonth.getDate() + 30);
    populateDateSelectors(nextMonth);

    $('dlg-add').showModal();
    $('f-name').focus();
  }

  $('btn-cancel-add').onclick = function() { $('dlg-add').close(); };

  $('btn-save-sub').onclick = async function() {
    const plan = getPlan();
    const name = $('f-name').value.trim();
    const amt = parseFloat($('f-amt').value);
    const prevAmt = parseFloat($('f-prev-amt').value) || 0;
    const cyc = $('f-cyc').value;
    const cycName = $('f-cyc-name').value.trim();
    const days = parseInt($('f-days').value, 10);

    const month = parseInt($('f-month').value, 10);
    const day = parseInt($('f-day').value, 10);
    const year = parseInt($('f-year').value, 10);
    const time = $('f-time').value || '09:00';
    const leadDays = parseInt($('f-lead').value, 10);
    const channelEl = document.querySelector('input[name="rem-channel"]:checked');
    const channel = channelEl ? channelEl.value : 'app';

    if ((channel === 'email' || channel === 'both') && !plan.emailAlerts) {
      $('dlg-add').close();
      $('dlg-upgrade').showModal();
      showToast('Automated Email reminders require Plus or Pro');
      return;
    }

    if (!name) return ($('form-err').textContent = 'Enter a service or bill name.');
    if (!(amt >= 0)) return ($('form-err').textContent = 'Enter a valid amount.');
    if (cyc === 'c' && !(days > 0)) return ($('form-err').textContent = 'Enter repeat days.');

    const dateIso = year + '-' + pad2(month + 1) + '-' + pad2(day);
    const saveBtn = $('btn-save-sub');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
      const payload = {
        name: name,
        category: selectedCategory,
        amount: amt,
        prev_amount: prevAmt,
        cyc: cyc,
        cycle_name: cyc === 'c' ? cycName : '',
        cycle_days: cyc === 'c' ? days : 30,
        next_renewal_date: dateIso,
        reminder_time: time,
        reminder_channel: channel,
        lead_days: leadDays,
        is_trial: $('f-trial').checked,
        active: true
      };

      if (sb && state.user && !state.user.isDemo) {
        payload.user_id = state.user.id;
        const { data, error } = await sb.from('renewals').insert([payload]).select().single();
        if (error) {
          $('form-err').textContent = error.message;
          return;
        }
        state.subs.push(data);
      } else {
        payload.id = 's' + Date.now();
        state.subs.push(payload);
      }

      $('dlg-add').close();
      renderDashboard();
      showToast('Scheduled ' + name + ' for ' + formatDisplayDate(dateIso, time));
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save renewal';
    }
  };

  // ==================== WARRANTY & RECEIPT VAULT MODAL ====================
  function openVaultModal() {
    const plan = getPlan();
    if (state.vault.length >= plan.maxVault) {
      $('dlg-upgrade').showModal();
      showToast(plan.maxVault === 0 ? 'Upgrade to Plus or Pro to unlock the Warranty Vault' : 'Reached ' + plan.maxVault + '-receipt limit on Plus');
      return;
    }
    $('v-item').value = '';
    $('v-price').value = '';
    $('v-store').value = '';
    $('v-receipt').value = '';
    $('v-err').textContent = '';
    const nextYr = new Date();
    nextYr.setFullYear(nextYr.getFullYear() + 1);
    $('v-expiry').value = isoDate(nextYr);
    $('dlg-vault').showModal();
  }

  $('btn-cancel-vault').onclick = function() { $('dlg-vault').close(); };

  function compressImageFile(file) {
    return new Promise(function(resolve) {
      if (!file) return resolve('');
      const reader = new FileReader();
      reader.onload = function(ev) {
        const img = new Image();
        img.onload = function() {
          const canvas = document.createElement('canvas');
          const maxW = 800;
          const scale = Math.min(1, maxW / img.width);
          canvas.width = img.width * scale;
          canvas.height = img.height * scale;
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.65));
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  $('btn-save-vault').onclick = async function() {
    const item = $('v-item').value.trim();
    const price = parseFloat($('v-price').value) || 0;
    const store = $('v-store').value.trim();
    const expiry = $('v-expiry').value;
    const file = $('v-receipt').files[0];

    if (!item) return ($('v-err').textContent = 'Enter the product or appliance name.');
    if (!expiry) return ($('v-err').textContent = 'Pick the warranty expiry date.');

    const btn = $('btn-save-vault');
    btn.disabled = true;
    btn.textContent = 'Saving...';

    try {
      const compressedData = await compressImageFile(file);
      const payload = {
        item_name: item,
        price: price,
        store_info: store,
        expiry_date: expiry,
        receipt_data: compressedData
      };

      if (sb && state.user && !state.user.isDemo) {
        payload.user_id = state.user.id;
        const { data, error } = await sb.from('warranties').insert([payload]).select().single();
        if (error) {
          $('v-err').textContent = error.message;
          return;
        }
        state.vault.push(data);
      } else {
        payload.id = 'v' + Date.now();
        state.vault.push(payload);
      }

      $('dlg-vault').close();
      renderDashboard();
      showToast('Saved ' + item + ' to Warranty Vault');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save to Vault';
    }
  };

  // ==================== LIST & UPGRADE ACTIONS ====================
  document.addEventListener('click', async function(e) {
    const upBtn = e.target.closest('[data-activate-plan]');
    if (upBtn) {
      const targetPlan = upBtn.getAttribute('data-activate-plan');
      await updatePlanInCloud(targetPlan);
      $('dlg-upgrade').close();
      showToast('Upgraded to PayPulse ' + PLAN_LIMITS[targetPlan].label + '!');
      return;
    }

    const vdel = e.target.closest('[data-vdel]');
    if (vdel) {
      const vid = vdel.getAttribute('data-vdel');
      if (!confirm('Delete this warranty record?')) return;
      state.vault = state.vault.filter(function(x) { return String(x.id) !== String(vid); });
      renderDashboard();
      if (sb && state.user && !state.user.isDemo) {
        await sb.from('warranties').delete().eq('id', vid);
      }
      return;
    }

    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.getAttribute('data-act');
    if (act === 'upgrade') {
      $('dlg-upgrade').showModal();
      return;
    }

    const id = btn.getAttribute('data-id');
    const item = state.subs.filter(function(x) { return String(x.id) === String(id); })[0];
    if (!item) return;

    if (act === 'paid') {
      const nextDate = nextCycleDate(item.next_renewal_date, item);
      item.next_renewal_date = nextDate;
      item.is_trial = false;
      renderDashboard();
      showToast('Marked paid · Next due ' + formatDisplayDate(nextDate, item.reminder_time));
      if (sb && state.user && !state.user.isDemo) {
        await sb.from('renewals').update({ next_renewal_date: nextDate, is_trial: false }).eq('id', item.id);
      }
    } else if (act === 'del') {
      if (!confirm('Remove ' + item.name + '?')) return;
      state.subs = state.subs.filter(function(x) { return String(x.id) !== String(id); });
      renderDashboard();
      showToast('Removed ' + item.name);
      if (sb && state.user && !state.user.isDemo) {
        await sb.from('renewals').delete().eq('id', id);
      }
    }
  });

  $('plan-badge').onclick = function() { $('dlg-upgrade').showModal(); };
  $('btn-open-upgrade').onclick = function() { $('dlg-upgrade').showModal(); };
  $('btn-close-upgrade').onclick = function() { $('dlg-upgrade').close(); };

  $('btn-currency').onclick = function() {
    state.cur = state.cur === '₹' ? '$' : '₹';
    renderDashboard();
  };

  $('btn-alerts').onclick = function() {
    if (!('Notification' in window)) {
      showToast('In-App toast alerts active');
      return;
    }
    Notification.requestPermission().then(function(perm) {
      $('btn-alerts').textContent = perm === 'granted' ? 'App Alerts ✓' : 'App Alerts';
      showToast(perm === 'granted' ? 'Browser & In-App alerts enabled!' : 'In-App banner alerts active');
    });
  };

  if ('Notification' in window && Notification.permission === 'granted') {
    $('btn-alerts').textContent = 'App Alerts ✓';
  }

  // ==================== BOOT & SESSION RESTORE ====================
  async function initApp() {
    if (sb) {
      const { data } = await sb.auth.getSession();
      if (data && data.session && data.session.user) {
        const u = data.session.user;
        const metaName = (u.user_metadata && u.user_metadata.full_name) || u.email.split('@')[0];
        const metaPlan = (u.user_metadata && u.user_metadata.plan_type) || 'free';
        state.user = {
          id: u.id,
          name: metaName.charAt(0).toUpperCase() + metaName.slice(1),
          email: u.email,
          plan: PLAN_LIMITS[metaPlan] ? metaPlan : 'free',
          isDemo: false
        };
        persist();
        switchView('app');
        await loadCloudData();
        return;
      }
    }

    if (state.user && state.user.isDemo) {
      switchView('app');
    } else {
      state.user = null;
      switchView('landing');
    }
  }

  initApp();
})();
