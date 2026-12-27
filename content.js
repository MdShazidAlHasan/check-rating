// Check Rating — Codeforces content script
// Shows problem rating, solve count, points, hides tags/ratings behind toggles,
// and provides quick shortcuts (Friends Standings, My Submissions, Status, Editorial).

const API_URL = "https://codeforces.com/api/problemset.problems";
const CACHE_KEY = "cf_problem_data_v2";
const LEGACY_CACHE_KEY = "cf_problem_data";
const SETTINGS_KEY = "cf_settings";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const DEFAULT_SETTINGS = {
  defaultTagsVisible: false,
  blindRatingMode: false,
  showProblemStats: true,
  listingDefaultTagsVisible: false,
  listingHideRatings: false,
};

// Runtime state
let currentSettings = { ...DEFAULT_SETTINGS };
let globalTagsVisible = false;
let listingRatingsHidden = false;
let ratingRevealed = false;
let inFlightFetch = null;

// ---------- Settings & Storage ----------

function loadSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get([SETTINGS_KEY], (result) => {
      resolve({ ...DEFAULT_SETTINGS, ...(result[SETTINGS_KEY] || {}) });
    });
  });
}

function getCachedProblemMap() {
  return new Promise((resolve) => {
    chrome.storage.local.get([CACHE_KEY, LEGACY_CACHE_KEY], (result) => {
      if (result[LEGACY_CACHE_KEY]) {
        chrome.storage.local.remove([LEGACY_CACHE_KEY]);
      }
      const cached = result[CACHE_KEY];
      if (cached && cached.map && Date.now() - cached.timestamp < CACHE_TTL_MS) {
        resolve(cached.map);
      } else {
        resolve(null);
      }
    });
  });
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

async function fetchProblemMap() {
  const cached = await getCachedProblemMap();
  if (cached) return cached;

  if (!inFlightFetch) {
    inFlightFetch = (async () => {
      try {
        const res = await fetch(API_URL);
        const data = await res.json();
        if (data.status !== "OK") throw new Error("CF API error");
        const compact = buildCompactCache(data.result);
        chrome.storage.local.set({ [CACHE_KEY]: compact });
        return compact.map;
      } finally {
        inFlightFetch = null;
      }
    })();
  }

  return inFlightFetch;
}

function findProblemEntry(map, contestId, index) {
  if (!map || !contestId || !index) return null;
  return map[`${contestId}${index.toUpperCase()}`] || null;
}

// ---------- URL & Page Helpers ----------

function parseProblemFromUrl() {
  const path = window.location.pathname;
  let match = path.match(/\/group\/([A-Za-z0-9]+)\/contest\/(\d+)\/problem\/([A-Za-z0-9]+)/);
  if (match) {
    return {
      groupId: match[1],
      contestId: parseInt(match[2], 10),
      index: match[3].toUpperCase(),
      isGym: false,
    };
  }
  match = path.match(/\/problemset\/problem\/(\d+)\/([A-Za-z0-9]+)/);
  if (match) {
    return { groupId: null, contestId: parseInt(match[1], 10), index: match[2].toUpperCase(), isGym: false };
  }
  match = path.match(/\/contest\/(\d+)\/problem\/([A-Za-z0-9]+)/);
  if (match) {
    return { groupId: null, contestId: parseInt(match[1], 10), index: match[2].toUpperCase(), isGym: false };
  }
  match = path.match(/\/gym\/(\d+)\/problem\/([A-Za-z0-9]+)/);
  if (match) {
    return { groupId: null, contestId: parseInt(match[1], 10), index: match[2].toUpperCase(), isGym: true };
  }
  return null;
}

function isListingPage() {
  const path = window.location.pathname;
  if (parseProblemFromUrl()) return false;
  const isProblemsetListing = path.startsWith("/problemset");
  const isContestListing = /^\/contest\/\d+(\/problems)?\/?$/.test(path);
  const isGymListing = /^\/gym\/\d+(\/problems)?\/?$/.test(path);
  const isGroupContestListing = /^\/group\/[A-Za-z0-9]+\/contest\/\d+(\/problems)?\/?$/.test(path);
  return isProblemsetListing || isContestListing || isGymListing || isGroupContestListing;
}

function getContestBaseUrl(contestId, isGym, groupId) {
  if (!contestId) return null;
  if (groupId) return `https://codeforces.com/group/${groupId}/contest/${contestId}`;
  if (isGym) return `https://codeforces.com/gym/${contestId}`;
  return `https://codeforces.com/contest/${contestId}`;
}

function setHidden(els, hidden) {
  els.forEach((el) => {
    el.style.setProperty("display", hidden ? "none" : "", "important");
  });
}

function getRatingTierClass(rating) {
  if (typeof rating !== "number") return "rating-unrated";
  if (rating < 1200) return "rating-newbie";
  if (rating < 1400) return "rating-pupil";
  if (rating < 1600) return "rating-specialist";
  if (rating < 1900) return "rating-expert";
  if (rating < 2200) return "rating-cm";
  if (rating < 2400) return "rating-master";
  if (rating < 2600) return "rating-gm";
  if (rating < 3000) return "rating-igm";
  return "rating-lgm";
}

// ---------- Panel Builder ----------

function buildPanel({
  rating,
  solvedCount = null,
  points = null,
  contestId = null,
  problemIndex = null,
  isGym = false,
  groupId = null,
  editorialUrl = null,
  hasToggle = false,
  hasRatingsToggle = false,
  showFriendsStanding = false,
  showShortcuts = false,
  sidebarMode = false,
} = {}) {
  const existing = document.getElementById("check-rating-container");
  if (existing) existing.remove();

  const hasRating = rating !== undefined;
  const baseUrl = getContestBaseUrl(contestId, isGym, groupId);
  const canShowFriends = showFriendsStanding && Boolean(baseUrl);

  if (!hasRating && !hasToggle && !hasRatingsToggle && !canShowFriends) {
    return null;
  }

  const container = document.createElement("div");
  container.id = "check-rating-container";
  if (sidebarMode) {
    container.classList.add("check-rating-sidebar");
  }

  let currentRating = rating;
  let currentSolved = solvedCount;
  let currentPoints = points;

  // 1. Rating badge
  let badge = null;
  function renderBadge() {
    if (!badge) return;
    const isBlind = currentSettings.blindRatingMode && !ratingRevealed;
    if (isBlind) {
      badge.className = "rating-blind";
      badge.textContent = "Rating: ??? (Click)";
      badge.title = "Click or press Alt+R to reveal rating";
    } else {
      badge.className = getRatingTierClass(currentRating);
      if (currentSettings.blindRatingMode) {
        badge.classList.add("rating-clickable");
        badge.title = "Click or press Alt+R to hide rating";
      } else {
        badge.removeAttribute("title");
      }
      badge.textContent = typeof currentRating === "number" ? `Rating: ${currentRating}` : "Rating: N/A";
    }
  }

  if (hasRating) {
    badge = document.createElement("span");
    badge.id = "check-rating-badge";
    badge.addEventListener("click", () => {
      if (!currentSettings.blindRatingMode) return;
      ratingRevealed = !ratingRevealed;
      renderBadge();
    });
    renderBadge();
    container.appendChild(badge);
  }

  // 2. Stats row (solved count & points)
  let statsEl = null;
  function renderStats() {
    if (!statsEl) return;
    if (!currentSettings.showProblemStats) {
      statsEl.innerHTML = "";
      return;
    }
    const parts = [];
    if (typeof currentSolved === "number") {
      parts.push(`Solved: ${currentSolved.toLocaleString()}`);
    }
    if (typeof currentPoints === "number") {
      parts.push(`${currentPoints} pts`);
    }
    statsEl.textContent = parts.join(" • ");
  }

  if (hasRating) {
    statsEl = document.createElement("div");
    statsEl.id = "check-rating-stats";
    renderStats();
    container.appendChild(statsEl);
  }

  // 3. Show / Hide Tags toggle button
  let button = null;
  if (hasToggle) {
    button = document.createElement("button");
    button.id = "check-rating-toggle-btn";
    button.type = "button";
    button.textContent = globalTagsVisible ? "Hide Tags" : "Show Tags";
    button.title = "Shortcut: Alt+T";
    container.appendChild(button);
  }

  // 4. Hide / Show Ratings toggle button (listing pages)
  let ratingsButton = null;
  if (hasRatingsToggle) {
    ratingsButton = document.createElement("button");
    ratingsButton.id = "check-rating-ratings-btn";
    ratingsButton.type = "button";
    ratingsButton.textContent = listingRatingsHidden ? "Show Ratings" : "Hide Ratings";
    ratingsButton.title = "Shortcut: Alt+R";
    container.appendChild(ratingsButton);
  }

  // 5. Friends Standings Redirection button
  let friendsLink = null;
  if (canShowFriends) {
    friendsLink = document.createElement("a");
    friendsLink.id = "check-rating-friends-btn";
    friendsLink.href = `${baseUrl}/standings/friends/true`;
    friendsLink.target = "_blank";
    friendsLink.rel = "noopener noreferrer";
    friendsLink.title = `View Friends Standings for Contest ${contestId} (Alt+F)`;
    friendsLink.innerHTML = `
      <svg class="check-rating-icon" viewBox="0 0 20 20" fill="currentColor">
        <path d="M9 6a3 3 0 11-6 0 3 3 0 016 0zM17 6a3 3 0 11-6 0 3 3 0 016 0zM12.93 17c.046-.327.07-.66.07-1a6.97 6.97 0 00-1.5-4.33A5 5 0 0119 16v1h-6.07zM6 11a5 5 0 015 5v1H1v-1a5 5 0 015-5z" />
      </svg>
      <span>Friends Standings</span>
    `;
    container.appendChild(friendsLink);
  }

  // 6. Quick Action Shortcuts (My Submissions, Status, Editorial)
  if (showShortcuts && baseUrl) {
    const shortcutsRow = document.createElement("div");
    shortcutsRow.className = "check-rating-shortcuts";

    const addShortcut = (label, href, title) => {
      const a = document.createElement("a");
      a.className = "check-rating-shortcut-link";
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = label;
      a.title = title;
      shortcutsRow.appendChild(a);
    };

    addShortcut("My Submissions", `${baseUrl}/my`, "View your submissions in this contest");
    if (problemIndex) {
      addShortcut("Status", `${baseUrl}/status/${problemIndex}`, `View all submissions for ${problemIndex}`);
    }
    if (editorialUrl) {
      addShortcut("Editorial", editorialUrl, "Open contest tutorial / editorial");
    }

    container.appendChild(shortcutsRow);
  }

  function updateData({ rating: newRating, solvedCount: newSolved, points: newPoints } = {}) {
    if (newRating !== undefined) {
      currentRating = newRating;
      if (!badge) {
        badge = document.createElement("span");
        badge.id = "check-rating-badge";
        container.insertBefore(badge, container.firstChild);
      }
      renderBadge();
    }
    if (newSolved !== undefined) currentSolved = newSolved;
    if (newPoints !== undefined) currentPoints = newPoints;
    renderStats();
  }

  return {
    container,
    button,
    ratingsButton,
    friendsLink,
    badge,
    renderBadge,
    renderStats,
    updateData,
  };
}

// ---------- Individual problem statement page ----------

function findContestMaterialsSidebox() {
  const sideboxes = document.querySelectorAll("#sidebar .roundbox");
  for (const box of sideboxes) {
    const caption = box.querySelector(".caption");
    if (caption && /contest\s*material|материалы/i.test(caption.textContent)) {
      return box;
    }
  }

  for (const box of sideboxes) {
    const caption = box.querySelector(".caption");
    const captionText = caption ? caption.textContent.trim() : "";
    if (captionText && /recent|top\s*rated|pay\s*attention|announcements|рейтинг|действия/i.test(captionText)) {
      continue;
    }
    const link = box.querySelector('a[href*="editorial"], a[href*="tutorial"]');
    if (link) {
      return box;
    }
  }

  return null;
}

function findEditorialUrl(contestMaterialsBox) {
  if (!contestMaterialsBox) return null;
  const links = contestMaterialsBox.querySelectorAll("a[href]");
  for (const link of links) {
    const text = link.textContent.trim();
    const href = link.getAttribute("href") || "";
    if (/tutorial|editorial|разбор/i.test(text) || /tutorial|editorial/i.test(href)) {
      return link.href;
    }
  }
  return null;
}

function findProblemTagsSidebox() {
  const tagBox = document.querySelector(".tag-box");
  if (tagBox) {
    const box = tagBox.closest(".roundbox.sidebox, #sidebar .roundbox, .roundbox, .sidebox");
    if (box) return box;
  }

  const sideboxes = document.querySelectorAll("#sidebar .roundbox, .roundbox.sidebox, .roundbox");
  for (const box of sideboxes) {
    const caption = box.querySelector(".caption");
    if (caption && /problem\s*tags|теги\s*задачи/i.test(caption.textContent)) {
      return box;
    }
  }

  const tagLink = document.querySelector("#sidebar a[href*='tags='], .sidebox a[href*='tags=']");
  if (tagLink) {
    const box = tagLink.closest(".roundbox.sidebox, #sidebar .roundbox, .roundbox, .sidebox");
    if (box) return box;
  }

  return null;
}

function extractRatingFromDom(sidebox) {
  if (!sidebox) return null;
  const diffTag = sidebox.querySelector('.tag-box[title*="Difficulty" i], .tag-box[title*="сложность" i]');
  if (diffTag) {
    const match = diffTag.textContent.match(/\*?(\d+)/);
    if (match) return parseInt(match[1], 10);
  }
  return null;
}

async function initProblemPage(parsed) {
  globalTagsVisible = currentSettings.defaultTagsVisible;
  ratingRevealed = !currentSettings.blindRatingMode;
  document.body.classList.toggle("check-rating-show-tags", globalTagsVisible);

  const contestMaterialsBox = findContestMaterialsSidebox();
  const editorialUrl = findEditorialUrl(contestMaterialsBox);
  const problemTagsBox = findProblemTagsSidebox();
  const sidebar = document.getElementById("sidebar");

  const tagBoxes = document.querySelectorAll(".tag-box");
  const hasTags = tagBoxes.length > 0 || Boolean(problemTagsBox);

  if (problemTagsBox) {
    problemTagsBox.classList.add("check-rating-tags-sidebox");
    problemTagsBox.style.setProperty("display", globalTagsVisible ? "" : "none", "important");
  }

  const domRating = problemTagsBox ? extractRatingFromDom(problemTagsBox) : null;
  const canMountInSidebar = Boolean(contestMaterialsBox || problemTagsBox || sidebar);

  const panel = buildPanel({
    rating: domRating,
    contestId: parsed.contestId,
    problemIndex: parsed.index,
    isGym: parsed.isGym,
    groupId: parsed.groupId,
    editorialUrl,
    hasToggle: hasTags,
    showFriendsStanding: true,
    showShortcuts: true,
    sidebarMode: canMountInSidebar,
  });

  if (panel) {
    if (contestMaterialsBox) {
      contestMaterialsBox.insertAdjacentElement("afterend", panel.container);
    } else if (problemTagsBox) {
      problemTagsBox.insertAdjacentElement("beforebegin", panel.container);
    } else if (sidebar) {
      sidebar.appendChild(panel.container);
    } else {
      document.body.appendChild(panel.container);
    }

    if (panel.button && hasTags) {
      panel.button.addEventListener("click", () => {
        globalTagsVisible = !globalTagsVisible;
        document.body.classList.toggle("check-rating-show-tags", globalTagsVisible);
        if (problemTagsBox) {
          problemTagsBox.style.setProperty("display", globalTagsVisible ? "" : "none", "important");
        } else {
          setHidden(document.querySelectorAll(".tag-box"), !globalTagsVisible);
        }
        panel.button.textContent = globalTagsVisible ? "Hide Tags" : "Show Tags";
      });
    }
  }

  try {
    const map = await fetchProblemMap();
    const entry = findProblemEntry(map, parsed.contestId, parsed.index);
    if (entry && panel) {
      panel.updateData({
        rating: typeof entry.r === "number" ? entry.r : domRating,
        solvedCount: typeof entry.s === "number" ? entry.s : null,
        points: typeof entry.p === "number" ? entry.p : null,
      });
    } else if (domRating === null && panel) {
      panel.updateData({ rating: null });
    }
  } catch (e) {
    console.warn("Check Rating: failed to fetch problem data", e);
  }

  return panel;
}

// ---------- Problem listing page (/problemset, /contest/ID, ...) ----------

function findListingTagContainers() {
  const containers = new Set();
  document.querySelectorAll('table.problems td > div[style*="float: right"]').forEach((div) => {
    if (div.querySelector('a[href*="tags="], a.notice')) {
      containers.add(div);
    }
  });
  return Array.from(containers);
}

function attachPerRowTagButtons(tagContainers) {
  tagContainers.forEach((div) => {
    if (div.dataset.checkRatingEnhanced === "true") return;
    div.dataset.checkRatingEnhanced = "true";

    const inner = document.createElement("span");
    inner.className = "check-rating-row-tags-inner";
    while (div.firstChild) {
      inner.appendChild(div.firstChild);
    }
    div.appendChild(inner);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "check-rating-row-tag-btn";
    btn.textContent = "Tags";
    btn.title = "Show/hide tags for this problem";
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const revealed = div.classList.toggle("check-rating-row-revealed");
      btn.textContent = revealed ? "Hide" : "Tags";
    });
    div.appendChild(btn);
  });
}

function setupListingRatingClickPeek() {
  document.querySelectorAll("table.problems span.ProblemRating").forEach((span) => {
    if (span.dataset.checkRatingBound === "true") return;
    span.dataset.checkRatingBound = "true";
    span.title = "Click to reveal/hide rating";
    span.addEventListener("click", () => {
      if (!document.body.classList.contains("check-rating-hide-ratings")) return;
      span.classList.toggle("check-rating-rating-revealed");
    });
  });
}

function initListingPage() {
  globalTagsVisible = currentSettings.listingDefaultTagsVisible;
  listingRatingsHidden = currentSettings.listingHideRatings;

  document.body.classList.toggle("check-rating-show-tags", globalTagsVisible);
  document.body.classList.toggle("check-rating-hide-ratings", listingRatingsHidden);

  const tagContainers = findListingTagContainers();
  const hasTags = tagContainers.length > 0;
  const ratingSpans = document.querySelectorAll("table.problems span.ProblemRating");
  const hasRatings = ratingSpans.length > 0;

  if (hasTags) {
    attachPerRowTagButtons(tagContainers);
  }
  if (hasRatings) {
    setupListingRatingClickPeek();
  }

  const panel = buildPanel({
    hasToggle: hasTags,
    hasRatingsToggle: hasRatings,
    showFriendsStanding: false,
    sidebarMode: false,
  });

  if (panel) {
    document.body.appendChild(panel.container);

    if (panel.button && hasTags) {
      panel.button.addEventListener("click", () => {
        globalTagsVisible = !globalTagsVisible;
        document.body.classList.toggle("check-rating-show-tags", globalTagsVisible);
        panel.button.textContent = globalTagsVisible ? "Hide Tags" : "Show Tags";
      });
    }

    if (panel.ratingsButton && hasRatings) {
      panel.ratingsButton.addEventListener("click", () => {
        listingRatingsHidden = !listingRatingsHidden;
        document.body.classList.toggle("check-rating-hide-ratings", listingRatingsHidden);
        panel.ratingsButton.textContent = listingRatingsHidden ? "Show Ratings" : "Hide Ratings";
      });
    }
  }

  return panel;
}

// ---------- Keyboard Shortcuts & Live Settings Sync ----------

function setupKeyboardShortcuts(activePanel, isProblem) {
  document.addEventListener("keydown", (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement?.isContentEditable) {
      return;
    }

    const key = e.key.toLowerCase();
    if (key === "t" && activePanel?.button) {
      e.preventDefault();
      activePanel.button.click();
    } else if (key === "r") {
      if (isProblem && activePanel?.badge && currentSettings.blindRatingMode) {
        e.preventDefault();
        activePanel.badge.click();
      } else if (!isProblem && activePanel?.ratingsButton) {
        e.preventDefault();
        activePanel.ratingsButton.click();
      }
    } else if (key === "f" && activePanel?.friendsLink) {
      e.preventDefault();
      activePanel.friendsLink.click();
    }
  });
}

function listenForSettingsChanges(activePanel, isProblem) {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes[SETTINGS_KEY]) return;
    const next = { ...DEFAULT_SETTINGS, ...(changes[SETTINGS_KEY].newValue || {}) };
    currentSettings = next;

    if (isProblem) {
      ratingRevealed = !next.blindRatingMode;
      if (activePanel) {
        activePanel.renderBadge();
        activePanel.renderStats();
      }
    } else {
      listingRatingsHidden = next.listingHideRatings;
      document.body.classList.toggle("check-rating-hide-ratings", listingRatingsHidden);
      if (activePanel?.ratingsButton) {
        activePanel.ratingsButton.textContent = listingRatingsHidden ? "Show Ratings" : "Hide Ratings";
      }
    }
  });
}

// ---------- Entry point ----------

async function init() {
  currentSettings = await loadSettings();

  const parsed = parseProblemFromUrl();
  let activePanel = null;
  let isProblem = false;

  if (parsed) {
    isProblem = true;
    activePanel = await initProblemPage(parsed);
  } else if (isListingPage()) {
    activePanel = initListingPage();
  }

  if (activePanel) {
    setupKeyboardShortcuts(activePanel, isProblem);
    listenForSettingsChanges(activePanel, isProblem);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
