// YT AdShield - Manifest V3 Background Service Worker
'use strict';

const DEFAULT_CONFIG = {
  enabled: true,
  blockPayloads: true,
  hideCosmetic: true,
  autoSkipFallback: true
};

const RULESET_ID = 'yt_adblock_rules';

// Per-tab blocked counts (in-memory; cleared on tab close/reload)
const tabCounts = new Map();

async function getConfig() {
  const data = await chrome.storage.local.get(['config']);
  return Object.assign({}, DEFAULT_CONFIG, data.config || {});
}

async function getTotalStats() {
  const data = await chrome.storage.local.get(['stats']);
  return Object.assign(
    { total: 0, payload: 0, dom: 0, skipped: 0 },
    data.stats || {}
  );
}

async function syncRuleset(enabled) {
  try {
    await chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds: enabled ? [RULESET_ID] : [],
      disableRulesetIds: enabled ? [] : [RULESET_ID]
    });
  } catch (err) {
    console.warn('[YT AdShield] Failed to update DNR ruleset:', err);
  }
}

async function updateBadge(tabId, enabled) {
  if (typeof tabId !== 'number' || tabId < 0) return;
  try {
    if (!enabled) {
      await chrome.action.setBadgeText({ tabId, text: 'OFF' });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#64748b' });
      return;
    }
    const count = tabCounts.get(tabId) || 0;
    const text = count > 999 ? '999+' : count > 0 ? String(count) : '';
    await chrome.action.setBadgeText({ tabId, text });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#dc2626' });
  } catch {
    // Tab may already be closed
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const config = await getConfig();
  await chrome.storage.local.set({ config });
  await syncRuleset(config.enabled);
});

chrome.runtime.onStartup.addListener(async () => {
  const config = await getConfig();
  await syncRuleset(config.enabled);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  tabCounts.delete(tabId);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && changeInfo.url) {
    tabCounts.set(tabId, 0);
    const config = await getConfig();
    await updateBadge(tabId, config.enabled);
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  if (msg.type === 'AD_BLOCKED') {
    const count = Math.max(1, Number(msg.count) || 1);
    const category = msg.category || 'payload';
    const tabId = sender.tab && sender.tab.id;

    (async () => {
      const config = await getConfig();
      if (!config.enabled) {
        sendResponse({ ok: false });
        return;
      }

      if (typeof tabId === 'number') {
        tabCounts.set(tabId, (tabCounts.get(tabId) || 0) + count);
        await updateBadge(tabId, true);
      }

      const stats = await getTotalStats();
      stats.total += count;
      if (category === 'payload') stats.payload += count;
      else if (category === 'dom') stats.dom += count;
      else if (category === 'skipped') stats.skipped += count;
      await chrome.storage.local.set({ stats });

      sendResponse({ ok: true, tabCount: tabCounts.get(tabId) || 0, stats });
    })();
    return true;
  }

  if (msg.type === 'GET_STATE') {
    (async () => {
      const config = await getConfig();
      const stats = await getTotalStats();
      const tabId = msg.tabId;
      const tabCount = typeof tabId === 'number' ? (tabCounts.get(tabId) || 0) : 0;
      sendResponse({ config, stats, tabCount });
    })();
    return true;
  }

  if (msg.type === 'SET_CONFIG') {
    (async () => {
      const prev = await getConfig();
      const next = Object.assign({}, prev, msg.config || {});
      await chrome.storage.local.set({ config: next });
      await syncRuleset(next.enabled);

      // Broadcast config update to all open YouTube tabs
      const tabs = await chrome.tabs.query({ url: '*://*.youtube.com/*' });
      for (const tab of tabs) {
        if (typeof tab.id === 'number') {
          await updateBadge(tab.id, next.enabled);
          chrome.tabs.sendMessage(tab.id, { type: 'CONFIG_UPDATED', config: next }).catch(() => {});
        }
      }
      sendResponse({ ok: true, config: next });
    })();
    return true;
  }

  if (msg.type === 'RESET_STATS') {
    (async () => {
      const stats = { total: 0, payload: 0, dom: 0, skipped: 0 };
      await chrome.storage.local.set({ stats });
      tabCounts.clear();
      const config = await getConfig();
      const tabs = await chrome.tabs.query({ url: '*://*.youtube.com/*' });
      for (const tab of tabs) {
        if (typeof tab.id === 'number') {
          await updateBadge(tab.id, config.enabled);
        }
      }
      sendResponse({ ok: true, stats });
    })();
    return true;
  }

  return false;
});
