const API_URL = "https://codeforces.com/api/problemset.problems";
const CACHE_KEY = "cf_problem_data_v2";
const SETTINGS_KEY = "cf_settings";

const DEFAULT_SETTINGS = {
  defaultTagsVisible: false,
  blindRatingMode: false,
  showProblemStats: true,
  listingDefaultTagsVisible: false,
  listingHideRatings: false,
};

const SETTING_IDS = Object.keys(DEFAULT_SETTINGS);

function formatAge(timestamp) {
  const diffMs = Date.now() - timestamp;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function buildCompactCache(result) {
  const map = {};
  const problems = result.problems || [];
  const stats = result.problemStatistics || [];

  for (const p of problems) {
    if (!p.contestId || !p.index) continue;
    const key = `${p.contestId}${p.index.toUpperCase()}`;
    const entry = {};
    if (typeof p.rating === "number") entry.r = p.rating;
    if (typeof p.points === "number") entry.p = p.points;
    map[key] = entry;
  }

  for (const st of stats) {
    if (!st.contestId || !st.index) continue;
    const key = `${st.contestId}${st.index.toUpperCase()}`;
    if (!map[key]) map[key] = {};
    if (typeof st.solvedCount === "number") map[key].s = st.solvedCount;
  }

  return {
    map,
    count: problems.length,
    timestamp: Date.now(),
  };
}

function renderCacheStatus(cached) {
  const el = document.getElementById("cache-status");
  if (!el) return;
  if (cached && cached.timestamp) {
    const count = cached.count ? cached.count.toLocaleString() : Object.keys(cached.map || {}).length.toLocaleString();
    el.textContent = `${count} problems • ${formatAge(cached.timestamp)}`;
  } else {
    el.textContent = "Not cached yet";
  }
}

function loadSettings() {
  chrome.storage.local.get([SETTINGS_KEY, CACHE_KEY], (res) => {
    const settings = { ...DEFAULT_SETTINGS, ...(res[SETTINGS_KEY] || {}) };
    for (const id of SETTING_IDS) {
      const checkbox = document.getElementById(id);
      if (checkbox) {
        checkbox.checked = Boolean(settings[id]);
      }
    }
    renderCacheStatus(res[CACHE_KEY]);
  });
}

function bindSettingToggles() {
  for (const id of SETTING_IDS) {
    const checkbox = document.getElementById(id);
    if (!checkbox) continue;
    checkbox.addEventListener("change", () => {
      chrome.storage.local.get([SETTINGS_KEY], (res) => {
        const current = { ...DEFAULT_SETTINGS, ...(res[SETTINGS_KEY] || {}) };
        current[id] = checkbox.checked;
        chrome.storage.local.set({ [SETTINGS_KEY]: current });
      });
    });
  }
}

function bindRefreshCache() {
  const btn = document.getElementById("refresh-cache-btn");
  const statusEl = document.getElementById("cache-status");
  if (!btn) return;

  btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.textContent = "Updating…";
    if (statusEl) statusEl.textContent = "Fetching from Codeforces…";

    try {
      const res = await fetch(API_URL);
      const data = await res.json();
      if (data.status !== "OK") throw new Error("CF API returned error");
      const compact = buildCompactCache(data.result);
      chrome.storage.local.set({ [CACHE_KEY]: compact }, () => {
        renderCacheStatus(compact);
      });
    } catch (err) {
      if (statusEl) statusEl.textContent = "Update failed. Try again.";
    } finally {
      btn.disabled = false;
      btn.textContent = "Refresh";
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  loadSettings();
  bindSettingToggles();
  bindRefreshCache();
});
