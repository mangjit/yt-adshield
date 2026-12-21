'use strict';

const els = {
  enabled: document.getElementById('toggle-enabled'),
  payloads: document.getElementById('toggle-payloads'),
  cosmetic: document.getElementById('toggle-cosmetic'),
  skip: document.getElementById('toggle-skip'),
  banner: document.getElementById('status-banner'),
  statusText: document.getElementById('status-text'),
  statTab: document.getElementById('stat-tab'),
  statTotal: document.getElementById('stat-total'),
  statPayload: document.getElementById('stat-payload'),
  statDom: document.getElementById('stat-dom'),
  statSkipped: document.getElementById('stat-skipped'),
  btnReset: document.getElementById('btn-reset'),
  btnReload: document.getElementById('btn-reload')
};

let activeTabId = null;

function render(state) {
  const { config, stats, tabCount } = state;
  els.enabled.checked = Boolean(config.enabled);
  els.payloads.checked = Boolean(config.blockPayloads);
  els.cosmetic.checked = Boolean(config.hideCosmetic);
  els.skip.checked = Boolean(config.autoSkipFallback);

  els.payloads.disabled = !config.enabled;
  els.cosmetic.disabled = !config.enabled;
  els.skip.disabled = !config.enabled;

  if (config.enabled) {
    els.banner.classList.remove('paused');
    els.statusText.textContent = 'Protection Active on YouTube';
  } else {
    els.banner.classList.add('paused');
    els.statusText.textContent = 'Protection Paused';
  }

  els.statTab.textContent = String(tabCount || 0);
  els.statTotal.textContent = String(stats.total || 0);
  els.statPayload.textContent = String(stats.payload || 0);
  els.statDom.textContent = String(stats.dom || 0);
  els.statSkipped.textContent = String(stats.skipped || 0);
}

async function refresh() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab && typeof tab.id === 'number' ? tab.id : null;
  const state = await chrome.runtime.sendMessage({ type: 'GET_STATE', tabId: activeTabId });
  if (state) render(state);
}

async function saveConfig() {
  const config = {
    enabled: els.enabled.checked,
    blockPayloads: els.payloads.checked,
    hideCosmetic: els.cosmetic.checked,
    autoSkipFallback: els.skip.checked
  };
  await chrome.runtime.sendMessage({ type: 'SET_CONFIG', config });
  await refresh();
}

els.enabled.addEventListener('change', saveConfig);
els.payloads.addEventListener('change', saveConfig);
els.cosmetic.addEventListener('change', saveConfig);
els.skip.addEventListener('change', saveConfig);

els.btnReset.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'RESET_STATS' });
  await refresh();
});

els.btnReload.addEventListener('click', async () => {
  if (activeTabId !== null) {
    await chrome.tabs.reload(activeTabId);
    window.close();
  }
});

refresh();
