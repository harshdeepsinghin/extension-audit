// Permission risk scoring configuration
const PERM_CATALOG = {
  // High risk
  'webRequest': { score: 35, severity: 'high', desc: 'Inspects and alters browser network requests.' },
  'webRequestBlocking': { score: 40, severity: 'high', desc: 'Blocks or redirects web requests in real-time.' },
  'declarativeNetRequest': { score: 35, severity: 'high', desc: 'Intercepts web requests with declarative rules.' },
  'cookies': { score: 30, severity: 'high', desc: 'Reads and modifies HTTP cookies across websites.' },
  'debugger': { score: 45, severity: 'high', desc: 'Attaches a debugger to tabs, gaining full browser control.' },
  'proxy': { score: 35, severity: 'high', desc: 'Redirects browser web traffic through custom servers.' },
  'scripting': { score: 40, severity: 'high', desc: 'Injects custom JavaScript/CSS into any active webpage.' },
  
  // Medium risk
  'tabs': { score: 15, severity: 'medium', desc: 'Reads tab titles, URLs, and active tab states.' },
  'webNavigation': { score: 15, severity: 'medium', desc: 'Listens to page load phases and navigation events.' },
  'storage': { score: 5, severity: 'low', desc: 'Stores local application configuration or state.' },
  'unlimitedStorage': { score: 5, severity: 'low', desc: 'Stores unlimited amounts of local data.' },
  'geolocation': { score: 20, severity: 'medium', desc: 'Requests precise physical location coordinates.' },
  'notifications': { score: 10, severity: 'medium', desc: 'Displays push notifications or alert boxes.' },
  'history': { score: 25, severity: 'high', desc: 'Reads and deletes browser search and visit history.' },
  'bookmarks': { score: 10, severity: 'medium', desc: 'Reads, modifies, or creates browser bookmarks.' },
  'clipboardRead': { score: 25, severity: 'high', desc: 'Intercepts data copied to the clipboard.' }
};

// Calculate local risk score
function calculateRisk(ext) {
  let score = 0;
  const permissionsList = [];

  // 1. Check API permissions
  if (ext.permissions) {
    ext.permissions.forEach(p => {
      if (PERM_CATALOG[p]) {
        score += PERM_CATALOG[p].score;
        permissionsList.push({
          name: p,
          severity: PERM_CATALOG[p].severity,
          desc: PERM_CATALOG[p].desc
        });
      } else {
        // Unknown or low risk standard permissions
        score += 2;
        permissionsList.push({
          name: p,
          severity: 'low',
          desc: 'Standard browser API access.'
        });
      }
    });
  }

  // 2. Check Host permissions
  let hasBroadHosts = false;
  if (ext.hostPermissions) {
    ext.hostPermissions.forEach(hp => {
      if (hp === '<all_urls>' || hp.includes('*://*/*') || hp.includes('http://*/*') || hp.includes('https://*/*')) {
        hasBroadHosts = true;
      }
    });
  }

  if (hasBroadHosts) {
    score += 40;
    permissionsList.unshift({
      name: 'All Websites access',
      severity: 'high',
      desc: 'Can read and alter your data on all websites you visit.'
    });
  }

  // 3. Developer mode unpacked risk
  if (ext.installType === 'development') {
    score += 15;
  }

  // Cap score at 100
  score = Math.min(100, score);
  
  // Classification
  let classification = 'Safe';
  let severityClass = 'safe';
  if (score > 80) {
    classification = 'Critical';
    severityClass = 'critical';
  } else if (score > 60) {
    classification = 'High';
    severityClass = 'high';
  } else if (score > 35) {
    classification = 'Medium';
    severityClass = 'medium';
  } else if (score > 15) {
    classification = 'Low';
    severityClass = 'low';
  }

  return {
    score,
    classification,
    severityClass,
    permissions: permissionsList
  };
}

// State management
let allExtensions = [];
let activeTab = 'all';
let searchQuery = '';

// Load and render extensions
async function loadExtensions() {
  if (typeof chrome === 'undefined' || !chrome.management) {
    // Mock data for development if opened inside regular browser tab
    allExtensions = getMockExtensions();
    render();
    return;
  }

  chrome.management.getAll((extensions) => {
    // Filter out our own extension
    const selfId = chrome.runtime.id;
    allExtensions = extensions
      .filter(ext => ext.id !== selfId && ext.type === 'extension')
      .map(ext => {
        const audit = calculateRisk(ext);
        return {
          id: ext.id,
          name: ext.name,
          version: ext.version,
          enabled: ext.enabled,
          icon: ext.icons && ext.icons.length > 0 ? ext.icons[ext.icons.length - 1].url : '',
          installType: ext.installType,
          score: audit.score,
          classification: audit.classification,
          severityClass: audit.severityClass,
          permissions: audit.permissions
        };
      });

    // Sort by enabled status (enabled first), then by score (highest first)
    allExtensions.sort((a, b) => {
      if (a.enabled !== b.enabled) {
        return a.enabled ? -1 : 1;
      }
      return b.score - a.score;
    });

    updateStats();
    render();
  });
}

// Update stats panel counters
function updateStats() {
  const total = allExtensions.length;
  const high = allExtensions.filter(e => e.score > 60).length;
  const medium = allExtensions.filter(e => e.score > 15 && e.score <= 60).length;

  document.getElementById('stat-total').innerText = total;
  document.getElementById('stat-high').innerText = high;
  document.getElementById('stat-medium').innerText = medium;
}

// Render list of extensions
function render() {
  const container = document.getElementById('extensions-list');
  container.innerHTML = '';

  // Filter based on active tab and search query
  const filtered = allExtensions.filter(ext => {
    const matchesSearch = ext.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          ext.id.toLowerCase().includes(searchQuery.toLowerCase());
    
    if (activeTab === 'risk') {
      return matchesSearch && ext.score > 15;
    }
    return matchesSearch;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="color: var(--slate-text-muted);">
          <circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>
        </svg>
        <p>No extensions match your filter criteria.</p>
      </div>
    `;
    return;
  }

  filtered.forEach(ext => {
    const card = document.createElement('div');
    card.className = 'ext-card';
    card.dataset.id = ext.id;

    // Build icon URL (fallback if missing)
    const iconSrc = ext.icon || `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" stroke="%2364748b" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="4"/></svg>`;

    card.innerHTML = `
      <div class="ext-main">
        <div class="ext-info-col">
          <img src="${iconSrc}" class="ext-icon" alt="" onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=http://www.w3.org/2000/svg width=24 height=24 fill=none stroke=%2364748b stroke-width=2><rect x=3 y=3 width=18 height=18 rx=4/></svg>'">
          <div class="ext-meta">
            <div class="ext-name" title="${ext.name}">${ext.name}</div>
            <div class="ext-ver">Version ${ext.version} ${ext.installType === 'development' ? '· Unpacked' : ''}</div>
          </div>
        </div>
        <div class="ext-actions-col">
          <span class="badge-score ${ext.severityClass}">${ext.score} ${ext.classification}</span>
          <label class="switch">
            <input type="checkbox" class="toggle-status" ${ext.enabled ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
          <button class="toggle-details">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="arrow-icon">
              <path d="m6 9 6 6 6-6"/>
            </svg>
          </button>
        </div>
      </div>
      <div class="ext-details">
        <p class="details-title">Security & Permissions Profile</p>
        <div class="permissions-list">
          ${renderPermissions(ext.permissions)}
        </div>
        <div class="details-actions">
          <button class="btn-uninstall">
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2M10 11v6M14 11v6"/>
            </svg>
            Uninstall
          </button>
        </div>
      </div>
    `;

    // Toggle status listener
    card.querySelector('.toggle-status').addEventListener('change', (e) => {
      const enabled = e.target.checked;
      toggleExtension(ext.id, enabled);
    });

    // Toggle details expand/collapse listener
    card.querySelector('.toggle-details').addEventListener('click', () => {
      card.classList.toggle('expanded');
    });

    // Uninstall click listener
    card.querySelector('.btn-uninstall').addEventListener('click', () => {
      uninstallExtension(ext.id);
    });

    container.appendChild(card);
  });
}

// Render permissions HTML list
function renderPermissions(perms) {
  if (!perms || perms.length === 0) {
    return `<div class="no-perms">Requires no critical permissions. Safe posture.</div>`;
  }

  return perms.map(p => `
    <div class="perm-item ${p.severity}">
      <span class="perm-bullet">&bull;</span>
      <div>
        <span class="perm-name">${p.name}</span>: 
        <span class="perm-desc">${p.desc}</span>
      </div>
    </div>
  `).join('');
}

// Toggle enabled status
function toggleExtension(id, enabled) {
  if (typeof chrome !== 'undefined' && chrome.management) {
    chrome.management.setEnabled(id, enabled, () => {
      loadExtensions();
    });
  } else {
    // Mock toggle state in browser tab
    const ext = allExtensions.find(e => e.id === id);
    if (ext) ext.enabled = enabled;
    loadExtensions();
  }
}

// Uninstall extension
function uninstallExtension(id) {
  if (typeof chrome !== 'undefined' && chrome.management) {
    chrome.management.uninstall(id, { showConfirmDialog: true }, () => {
      loadExtensions();
    });
  } else {
    // Mock remove state in browser tab
    if (confirm("Mock: Are you sure you want to uninstall this extension?")) {
      allExtensions = allExtensions.filter(e => e.id !== id);
      loadExtensions();
    }
  }
}

// Mock extensions data for testing locally inside regular browser window
function getMockExtensions() {
  return [
    {
      id: 'cjpalhdlnbpafiamejdnhcphjbkeiagm',
      name: 'uBlock Origin',
      version: '1.57.2',
      enabled: true,
      icon: '',
      installType: 'normal',
      score: 55,
      classification: 'Medium',
      severityClass: 'medium',
      permissions: [
        { name: 'All Websites access', severity: 'high', desc: 'Can read and alter your data on all websites you visit.' },
        { name: 'webRequest', severity: 'high', desc: 'Inspects and alters browser network requests.' },
        { name: 'webRequestBlocking', severity: 'high', desc: 'Blocks or redirects web requests in real-time.' },
        { name: 'storage', severity: 'low', desc: 'Stores local application configuration or state.' }
      ]
    },
    {
      id: 'ghbmnnjooekpmoecghaicohiolgggaoi',
      name: 'Google Docs Offline',
      version: '1.83.0',
      enabled: true,
      icon: '',
      installType: 'normal',
      score: 15,
      classification: 'Safe',
      severityClass: 'safe',
      permissions: [
        { name: 'storage', severity: 'low', desc: 'Stores local application configuration or state.' }
      ]
    },
    {
      id: 'custom_malicious_unpacked',
      name: 'Malicious AdsBlocker Unpacked',
      version: '0.0.1',
      enabled: true,
      icon: '',
      installType: 'development',
      score: 95,
      classification: 'Critical',
      severityClass: 'critical',
      permissions: [
        { name: 'All Websites access', severity: 'high', desc: 'Can read and alter your data on all websites you visit.' },
        { name: 'debugger', severity: 'high', desc: 'Attaches a debugger to tabs, gaining full browser control.' },
        { name: 'clipboardRead', severity: 'high', desc: 'Intercepts data copied to the clipboard.' }
      ]
    }
  ];
}

// Initial Bindings
document.addEventListener('DOMContentLoaded', () => {
  loadExtensions();

  // Search input binding
  document.getElementById('search-input').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    render();
  });

  // Filter tabs binding
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      activeTab = e.target.dataset.tab;
      render();
    });
  });
});
