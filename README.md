# Check Rating

A modern Chrome extension for Codeforces:
- Shows the problem's **difficulty rating** with all official rank-tier colors (Newbie through Legendary Grandmaster), plus **solve count** and **problem points**.
- **Hides problem tags** by default on both problem statement and problemset listing pages (no spoilers!).
- Supports **Blind Practice Mode** (hides rating as `???` until clicked) and **listing rating blur** on `/problemset`.
- Adds **Per-Row Tag Toggles** on problemset listing tables so you can peek at a single problem's tags without spoiling the rest.
- Provides quick shortcuts for **Friends Standings**, **My Submissions**, **Problem Status**, and **Editorial**.
- Includes a **Settings Popup** to configure defaults, view cache status, and manually refresh the problem cache.
- Supports **Keyboard Shortcuts**: `Alt + T` (toggle tags), `Alt + R` (toggle rating), `Alt + F` (open Friends Standings).

## Features & How It Works

1. **Problem Statement Pages (Sidebar Panel)**:
   - Reads the contest/group/gym ID and problem index from the URL (`/problemset/problem/:id/:idx`, `/contest/:id/problem/:idx`, `/gym/:id/problem/:idx`, `/group/:groupId/contest/:id/problem/:idx`).
   - Fetches difficulty rating, points, and solve counts from the public Codeforces API, storing a compact $O(1)$ lookup map in `chrome.storage.local` for 24 hours.
   - Positions a sleek card directly **below the Contest materials section** in the sidebar.
   - Displays a color-coded rank tier rating badge (or `??? (Click)` in Blind Practice Mode), solve count & points, a "Show Tags" / "Hide Tags" toggle, "Friends Standings", and quick links for "My Submissions", "Status", and "Editorial" (when available).
   - Hides the native Codeforces "Problem tags" sidebar box by default to avoid spoilers.

2. **Problemset & Contest Listing Pages**:
   - Works across `/problemset`, `/contest/:id`, `/gym/:id`, and `/group/:groupId/contest/:id` problem tables.
   - Hides tag lists by default (zero-flicker) and adds a per-row `Tags` button to reveal individual problems.
   - Optionally blurs ratings in the table until clicked, controlled via the floating pill or extension popup.

3. **Settings Popup**:
   - Click the extension icon in Chrome's toolbar to toggle defaults for problem pages and listing pages, view keyboard shortcuts, or refresh the cached Codeforces problemset data.

## Install (unpacked, for testing)

1. Open Chrome and go to `chrome://extensions`.
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select this extension folder (`check-rating2`).
5. Visit any Codeforces problem page or problemset listing:
   - Problem page: `https://codeforces.com/contest/2264/problem/C`
   - Problemset page: `https://codeforces.com/problemset?tags=1200-1500`
   - Filtered/sorted: `https://codeforces.com/problemset?order=BY_RATING_ASC`
