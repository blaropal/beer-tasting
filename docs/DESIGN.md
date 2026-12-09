# Beer Tasting — Design & Implementation Plan

> **Status:** Draft v3 (2026-12-07). Includes the decisions from the design review ("grill") session. This is the reference for anyone (human or agent) building the app.
> When code and this document disagree, either fix the code or update this document in the same change. Never leave them diverging silently.
> Decisions marked **[DECISION]** are settled. Items in [§15 Open questions](#15-open-questions) are not, and should be raised with the owner rather than guessed.

---

## 1. Overview

A web app for running a group beer tasting.

- A **host** creates a **tasting room**: they pick the beers and define a weighted scoring scheme.
- The host runs the tasting from a **dashboard**, which is shown on a shared screen (TV/projector) for the whole group.
- **Tasters**, including the host, join from their phone browsers with a **room code + password** and score each beer as it comes up.
- The host reveals each beer's scores on the dashboard, and at the end reveals the final ranking with a podium.

### Goals

- Zero-install for tasters: open a URL on a phone, type code + password + name, done.
- Live, synchronised flow: every screen reflects the current state within ~1 s.
- Configurable, weighted scoring per room, always summing to exactly 100%.
- Robust to phones sleeping, refreshing, dying, or briefly losing connection.
- Icelandic-first UI, with English available.

### Non-goals (v1)

- User accounts / profiles. ("My tastings" is device-local; see [§3.6](#36-my-tastings).)
- Native mobile apps.
- Social features, sharing to Untappd.
- Multiple rounds of the same beer, or multiple independent hosts per room.
- Features listed in [§14 Future features](#14-future-features).

---

## 2. Glossary

| Term                       | Meaning                                                                                                                                                                                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Room** (tasting room)    | One tasting event. Has a code, password, beers, criteria, participants, and a state.                                                                                                                                                                                     |
| **Creator passcode**       | A single global passcode required to create rooms during the testing phase.                                                                                                                                                                                              |
| **Host**                   | The person who created the room and controls it. Host power belongs to whoever holds a **host credential**: the host token (the dashboard device) or a paired host remote token. It is separate from tasting. The host tastes by joining as a taster like everyone else. |
| **Dashboard**              | The host's main view, shown on a shared screen for the whole group. It is the only place where individual tasters' scores are shown.                                                                                                                                     |
| **Host remote**            | A phone paired with the room's host controls (Start / Reveal / Next, etc.), so the host doesn't need to walk to the dashboard device. Usually the host's own taster phone.                                                                                               |
| **Pairing code**           | A single-use, 2-minute token shown as a QR code on the dashboard. It is used to pair a host remote or to re-link a taster.                                                                                                                                               |
| **Re-link**                | Moving an existing taster identity (name + all their scores) to a new device, through a host-issued pairing code.                                                                                                                                                        |
| **Taster**                 | A participant who joined via code + password and scores beers.                                                                                                                                                                                                           |
| **Beer**                   | An entry in a room's lineup: a snapshot of beer data copied from the catalog (Vínbúðin) or entered manually.                                                                                                                                                             |
| **Catalog**                | Our locally cached copy of the beers sold by Vínbúðin, used for search when creating a room.                                                                                                                                                                             |
| **Criterion**              | A named scoring dimension (e.g. "Ilmur" / "Aroma") with an integer weight in percent.                                                                                                                                                                                    |
| **Scoring scheme**         | The set of criteria for a room. Weights sum to exactly 100.                                                                                                                                                                                                              |
| **Round**                  | The tasting of one beer: from when it is shown until its scores are revealed (or it is skipped).                                                                                                                                                                         |
| **Score sheet**            | One taster's scores for all criteria of one beer, plus an optional one-line **comment** that the group sees after the reveal (milestone 14).                                                                                                                             |
| **Weighted total**         | A single taster's score for a beer: Σ(score × weight / 100).                                                                                                                                                                                                             |
| **Beer score**             | The mean of all submitted weighted totals for a beer.                                                                                                                                                                                                                    |
| **Lineup / tasting order** | The ordered list of beers to taste. Either host-defined or randomised.                                                                                                                                                                                                   |

---

## 3. User flows

### 3.1 Host: create a room

1. Host opens `/` → "Create tasting".
2. **Creator passcode** (only when room creation is gated; see [§9.1](#91-room-creation-gate)). It is asked once per device and remembered in `localStorage`.
3. **Details:** room name, password (required, min 4 chars), and an optional **Christmas theme** ([§11.7](#117-christmas-theme)).
4. **Beers:** search the Vínbúðin catalog (shown by default), or open **Add a beer by hand** for the manual form. The form also opens when a beer is edited, and folds away again with Close. When search is unavailable, the message links straight to manual entry. At least 1 beer, max 30. The same catalog beer cannot be added twice. Manual entries are not checked for duplicates.
5. **Scoring:** add criteria (name + weight %). A live indicator shows the weight sum, and the host cannot proceed unless it equals exactly 100. "Use template" pre-fills the default ([§5.3](#53-default-template)) in the host's current UI language.
6. **Order:** reorder beers with up/down buttons (keyboard- and touch-friendly), or toggle **"Random order"**.

The wizard keeps its draft in `localStorage`, so a refresh doesn't lose a half-built lineup. The draft is cleared once the room is created. 7. Create → server returns room code + host token → the room is added to "My tastings" and the host is redirected to the **dashboard** (lobby state).

All configuration is editable while the room is in `LOBBY`. It is **locked** once the tasting starts. The only lineup changes allowed after that are skips ([§3.3](#33-running-the-tasting)).

### 3.2 Taster: join (including the host)

1. Taster opens `/join`, or scans the QR code on the dashboard, which links to `/join/ABC123`.
2. Enters room code, password, display name.
3. Server validates, creates a participant, returns a participant token (stored in `localStorage`, added to "My tastings").
4. Taster sees a waiting screen ("Waiting for the host to start…"). The dashboard's lobby list updates live with their name.

[DECISION] The host joins as a taster the same way, from their phone. Their taster identity is an ordinary participant and is not linked to the host role.

Joining a `FINISHED` room shows the read-only results ([§3.4](#34-final-results)) instead of the join form.

### 3.3 Running the tasting

1. **Start:** Host clicks **Start tasting**. If random order is selected, the server shuffles the lineup **now** and persists it. Room → `IN_PROGRESS`, round 1 opens.
2. **Dashboard during a round:** shows the current beer (image, name, producer, style, ABV, volume, country, description when available) and "Beer 2 / 6". It also shows a submission tracker: each taster's name, ✓ once submitted, and **greyed out when offline**. **Score values are never shown before the reveal.**
3. **Taster phone during a round:** the current beer and one input per criterion. Below them is an optional one-line **comment** (≤ 80 chars, "shown on the TV after the reveal"), then a **Submit** button that is enabled once every criterion has a value. After submitting, the taster sees "Submitted — waiting for the reveal". They can **edit** their sheet until the round is revealed.
4. **Reveal** [DECISION]: a **host-triggered** reveal. There is no auto-reveal.
   - The host has one **Reveal** button. While some tasters haven't submitted, it reads "Reveal (3/5)" and asks for confirmation when pressed. This is the "force reveal": missing sheets are simply excluded.
   - Once every taster the room waits for has submitted, the button becomes prominent: "All in — Reveal!"
   - The room waits for **every participant who has not been removed**, online or not [DECISION]. If someone has left, the host either removes them or reveals early. Removed tasters' previously submitted scores still count.
   - Reveal requires at least one submitted sheet.
5. **Reveal, dashboard (shared screen):**
   - The beer score (large), per-criterion averages, and a table of each taster's weighted total and per-criterion scores.
   - Each taster's **comment** is shown in quotes under their name. Comments are never sent before the reveal.
   - **"Next up: <beer>"** is shown, so whoever is pouring can prepare [DECISION].
6. **Reveal, taster phone** [DECISION]: **only** the taster's own scores, weighted total and comment, next to the group's beer score and per-criterion averages. Other tasters' individual scores are never sent to phones.
7. **Reopen** [DECISION]: while the revealed round is still the current one (before Next beer), the host can **Reopen** it.
   - Existing sheets stay submitted.
   - Every taster gets their sheet back in edit mode with a "Round reopened" banner.
   - The host reveals again when ready.
   - Earlier rounds can never be reopened.
8. **Next beer:** the host clicks **Next beer** and the next round opens. Repeat.
9. **Skip upcoming beer** [DECISION]: at any time during `IN_PROGRESS`, the host can remove a not-yet-tasted beer from the remaining lineup (e.g. a bottle is missing). It's marked skipped and excluded from results.
10. **Skip current beer** [DECISION, nice-to-have, late milestone]: while a round is open or revealed, the host can skip it after a confirmation. Its sheets are discarded, the beer is excluded from results, and the next beer opens, or final results become available if it was the last one.
11. **End tasting now** [DECISION]: the host can end early after a confirmation. All untasted beers are marked skipped. If the current round is open, the host is asked to reveal it first or skip it.
12. After the last remaining beer is revealed, the dashboard shows **Reveal final results** instead of Next beer. Room → `FINISHED` once clicked.

All host actions above are available both on the dashboard and on any paired host remote ([§3.5](#35-host-remote-and-re-link)).

### 3.4 Final results

- **Dashboard:** an animated **podium**, revealed 3rd → 2nd → 1st. Only once the podium has finished (about 3.4 s) do the full ranking table and then the awards fade in, so the table can't spoil the winner. The table: rank, beer, producer, per-criterion averages and beer score. The number of scores per beer is only in the Excel file. Under the awards, **Scores by beer** ("Einkunnir eftir bjórum") lists each beer folded away, opening to every taster's scores and comments.
  - With 2 ranked beers, the podium shows two steps. With 1, the podium is skipped and the result is shown directly.
  - Skipped beers are not listed.
- **Taster phones:** the group ranking (beer scores only), next to their **personal ranking**: their own weighted totals and comments for each beer.
- **Kept indefinitely** [DECISION]: finished rooms are never deleted, and they are read-only.
  - Anyone with **room code + password** can open the read-only results page (`/room/:code/results`), which matches the final dashboard: podium, ranking, per-taster table with comments.
  - Tasters who still hold their token see their personal view, including their own comments or notes.
- **Awards** (milestone 13, [§5.4](#54-awards)): below the ranking, the dashboard shows up to 6 light-hearted awards, such as "Most generous: Anna" or "Biggest IPA fan: Siggi". The results page shows them too. **[DECISION]** Awards are for the big screen only. Phones show a few personal facts instead ("Your favourite style: Stout"). **[DECISION]** Teasing awards (Toughest critic, Fence sitter, Polar opposites) are shown on the shared screen too; the tone is friendly.
- **Excel export** (milestone 12) **[DECISION: host only]**: the host can download the room's score data as an `.xlsx` file from the final dashboard, from the host remote, and from the results page when the device holds a host or remote token. The file is in the requesting device's language. Sheets:
  1. **Summary:** room name, dates, number of tasters and beers, criteria and weights.
  2. **Ranking:** rank, beer, producer, style, ABV, volume, country, beer score, per-criterion averages, number of scores.
  3. **Scores:** one row per beer × taster: each criterion and the weighted total. Header row frozen, with autofilter, so it is ready for pivot tables.
  4. **Matrix:** beers down, tasters across, weighted totals, with the beer score at the end.
  5. **Awards:** the awards and the number behind each one.
  - Numbers are stored as numbers (format `0.00`), not text.
  - The Scores sheet has a **Comment** column. Skipped beers are not listed.
  - File name: `<room name slug>-<YYYY-MM-DD>.xlsx`.

### 3.5 Host remote and re-link

**Host remote** [DECISION]:

1. On the dashboard, the host clicks **"Control from phone"** ("Stjórna úr síma") in the small ☰ menu of the dashboard header. A QR code appears with a **single-use pairing code that expires after 2 minutes**. It is only shown after this click, because the dashboard is on a shared screen.
2. The host scans it with their phone, which receives its own **host remote token**.
3. On a phone that is also a taster, the taster view gets a compact **host controls** bar: Start / Reveal / Reopen / Next / Skip / End / Reveal final. A phone with only a remote token gets a remote-only view.
4. The dashboard lists paired remotes, and the host can **revoke** any of them.

**Re-link** [DECISION]: when a taster's phone dies or loses its token:

1. On the dashboard (or a host remote), the host taps that taster → **"Re-link device"**. A single-use, 2-minute pairing QR code appears.
2. The taster scans it on the new device. That device receives a new participant token for the **same** participant (same name, same scores). The old token is invalidated.

### 3.6 My tastings

[DECISION] The home page shows a device-local **"My tastings"** list: every room this device hosted, joined, or paired a remote for, with its name, date, status and role. It is stored in `localStorage` alongside the tokens. The section is hidden entirely while the device has no tastings. Clearing the browser loses the list, not the rooms, which code + password can still open.

**Keeping the list current** (milestone 11): when the home page opens, it sends the stored codes and tokens to `POST /api/rooms/status`. That returns each room's current status, or `GONE` when the room no longer exists. Statuses are updated, and `GONE` entries are dropped with their tokens. Without this, a tasting the device last saw "In progress" stays that way forever.

**Removing entries** (milestone 11): every row ends with an **×**, which asks for one confirmation. For an unfinished tasting this device hosts (or holds a remote for), × **cancels** the tasting ([§3.7](#37-cancel-a-tasting-milestone-11)). For any other row it only forgets the entry and its tokens on this device; the room itself is untouched.

### 3.7 Cancel a tasting (milestone 11)

For abandoned or test tastings. **[DECISION]** Cancelling **deletes the room** and everything in it (no CANCELLED status is kept), using the same cascading delete as the 7-day LOBBY clean-up.

- **Who:** the host token or a host remote token.
- **When:** in `LOBBY` and `IN_PROGRESS`. **[DECISION]** Finished rooms can't be cancelled: they are kept indefinitely ([§9.5](#95-data-retention-decision)) and can only be removed from a device's list.
- **Where:**
  - On the **home page**, with the **×** on the **My tastings** row of an unfinished tasting this device hosts or holds a remote for.
  - On the **dashboard**: in the lobby next to "Edit setup", and during the tasting in the lineup panel next to "End tasting now".
  - In the host remote's menu.
- **Confirmation:** a dialog naming the room: "Cancel '<name>'? Everyone's scores are deleted. This can't be undone." Destructive styling, with focus on the safe button.
- **Effect:**
  1. `DELETE /api/rooms/:code` deletes the room in one transaction.
  2. The server sends `roomCancelled` to every socket in the room, then disconnects them.
  3. Phones and remotes show "This tasting was cancelled by the host", with a link home. They forget the room and its tokens.
  4. Later requests for the code get `ROOM_NOT_FOUND`. A command already in flight fails the same way.

### 3.8 Blind tasting and guessing (milestone 15)

A room-level option. Nobody knows which beer is in the glass until it is revealed, and tasters can try to guess it. This turns the evening into a game, and labels and brands can't sway the scores.

**Setting up**

- A **"Blind tasting" (Blindsmökkun)** toggle in the wizard's Order step, also editable in the lobby with Edit setup. It is stored as `rooms.blind_mode`.
- Turning it on suggests **random order**. A fixed order the host typed in is easy to remember, so random keeps the host guessing too (see [§15](#15-open-questions)).
- Two guessing options, both on by default when blind mode is on:
  - **Guess the beer:** pick which beer from the lineup is in the glass.
  - **Guess the ABV:** a slider in 0.5 % steps. Beers without a known ABV skip it.

**While a round is open**

- **TV:** the beer is shown only as **"Bjór #3"** (its position), without a name, producer, style, ABV, picture or description. "Next up" and the lineup panel are hidden on the TV.
- **Host remote:** shows the real beer, so the person pouring knows which bottle to open: "Helltu: Lava · næst: Gull".
- **Phones:** "Bjór #3" too, plus the guesses under the score sliders. "Guess the beer" lists the lineup's beers that have not been revealed yet, so the choices shrink as the evening goes on. Both guesses are optional, and they are sent and edited together with the scores.

**At the reveal**

- The TV reveals the beer's identity together with the scores, with a short "It was … Lava!" moment.
- Each taster's row on the score sheet shows their guess with ✓ or ✗ (and their ABV guess), next to their comment. Below it: "3 af 5 giskuðu rétt".
- Phones show the beer's identity, the taster's own guess and whether it was right.

**At the end**

- **"Giskkeppnin" (Guessing game):** a short leaderboard on the final screen, after the ranking: correct beer guesses first, then the smallest average ABV error.
- **Awards:** "Besta nefið" / "Best nose" (most correct beer guesses) and "Áfengisspámaðurinn" / "ABV whisperer" (smallest average ABV error). They go first after the group's favourite style, and follow the same eligibility rules (at least 3 guesses).
- **Excel:** the Scores sheet gets "Guess" and "ABV guess" columns, and a new **Guesses** sheet holds the leaderboard.

**Privacy and data**

- Beer identity is removed from taster snapshots of `OPEN` rounds in blind rooms, on the server, as for other private data ([§7.2](#72-communication-model)). Phones also never get upcoming beers' details beyond the names in the guess list.
- The host snapshot keeps the identity, because the remote needs it. The **dashboard hides it in the UI** while the round is open. The dashboard is the host's own device, so tasters never receive it.
- Guesses are private until the reveal, like scores: `score_sheets.guess_beer_id` (nullable) and `score_sheets.guess_abv` (nullable).
- Guesses never affect beer scores.

---

## 4. Room state machine

```
                start()
  LOBBY ──────────────────▶ IN_PROGRESS
                              │
          ┌───────────────────┴────────────────────────────────────────────┐
          │  current round:                                                 │
          │    OPEN ──reveal()──▶ REVEALED ──nextBeer()──▶ (next round OPEN)│
          │      ▲                    │                                     │
          │      └─────reopen()───────┘                                     │
          │    OPEN/REVEALED ──skipCurrent()──▶ SKIPPED ──▶ (next round)    │
          │  skipUpcoming(beer), endTasting() available throughout          │
          └───────────────────┬────────────────────────────────────────────┘
                              │ revealFinal()   [current round REVEALED/SKIPPED and no beers remain]
                              ▼
                           FINISHED  (read-only, kept indefinitely)
```

- `room.status`: `LOBBY | IN_PROGRESS | FINISHED`
- `room.currentRoundIndex`: `null` in LOBBY, `0..n-1` while IN_PROGRESS.
- `round.status`: `OPEN | REVEALED | SKIPPED`.
- `beer.skipped`: set by `skipUpcoming`, `skipCurrent`, or `endTasting`. Remaining beers are those not yet used by a round and with `skipped = false`, in tasting order.
- Guards (each failure has an error code, listed in `TRANSITION_ERRORS`):
  - `start` needs status LOBBY, at least one non-removed taster (`NO_PARTICIPANTS`) and at least one beer (`NO_BEERS`).
  - `submitSheet` needs the current round to be OPEN (`ROUND_NOT_OPEN`) and the participant not removed (`PARTICIPANT_REMOVED`).
  - `reveal` needs at least one sheet (`NO_SUBMISSIONS`), even when forced. Without `force`, every non-removed taster must have submitted (`NOT_ALL_SUBMITTED`).
  - `reopen` only applies to the current round.
  - `nextBeer` needs the current round to be REVEALED or SKIPPED (`CURRENT_ROUND_OPEN`) and at least one remaining beer (`NO_REMAINING_BEERS`).
  - `skipUpcoming` only applies to remaining beers (`BEER_NOT_UPCOMING`).
  - `skipCurrent` works on an OPEN or REVEALED round. It discards the round's sheets, marks the beer skipped and **opens the next remaining beer automatically**. If none remain, final results become available.
  - `endTasting` with an OPEN current round is rejected (`CURRENT_ROUND_OPEN`). The host must reveal or skip it first. It marks all remaining beers skipped. It does **not** finish the room: the host then clicks Reveal final results, so the podium moment is kept.
  - `revealFinal` needs the current round not OPEN and no remaining beers (`BEERS_REMAINING`). It is allowed even if every beer was skipped, in which case the room finishes with "no results".
  - `join` is rejected in FINISHED, for duplicates (`ALREADY_JOINED`) and at 50 non-removed participants (`ROOM_FULL`).
- All transitions are **server-side** and validated against the current state. Every host command that acts on a round carries the `roundIndex` it was issued against, and a mismatch fails with `ROUND_MISMATCH`.
- **Retries are safe:**
  - A command whose target is already reached for the same round (a second `reveal`, `reopen`, `skipUpcoming`, `skipCurrent`, `endTasting` or `revealFinal`, or removing an already removed participant) succeeds with `changed: false`.
  - A stale `nextBeer` fails with `ROUND_MISMATCH` instead of skipping a beer.
- The state machine lives in a pure module (`packages/shared/src/stateMachine.ts`) with no I/O.
  - `transition(state, command, { shuffle? })` returns the new state plus **effects** for the server to perform: `discardSheets`, `roundOpened`.
  - Selectors such as `remainingBeers`, `nextUpBeer`, `pendingParticipants`, `allSubmitted` and `canRevealFinal` drive the UI.

---

## 5. Scoring system

### 5.1 Rules

- A room has **1–10 criteria**. Each criterion has a `name` (1–40 chars, unique within the room, case-insensitive) and a `weight` (integer, 1–100).
- **Σ weights must equal exactly 100.** [DECISION] Weights are **integers** to avoid floating-point drift. This is validated on the client (for UX) and on the server (as the authority), using the same shared zod schema.
- The UI offers a "Distribute evenly" helper. When the split isn't even, the extra points go to the first criteria (e.g. 3 criteria → 34/33/33).
- **Score scale** [DECISION]: fixed at **1–10 in steps of 0.5**. It is defined once as constants in `packages/shared` (`SCORE_MIN = 1`, `SCORE_MAX = 10`, `SCORE_STEP = 0.5`).
- Every criterion must be scored for a sheet to be submittable (no partial sheets). The comment is optional.
- Criteria names are host-entered free text and are **never translated**.

### 5.2 Calculation

```
weightedTotal(sheet)   = Σ_c  sheet.score[c] × weight[c] / 100          // also on the 1–10 scale
beerScore(beer)        = mean(weightedTotal(sheet) for submitted sheets of beer)
criterionAvg(beer, c)  = mean(sheet.score[c] for submitted sheets of beer)
```

- Only beers whose round is **REVEALED** take part in results. Skipped beers are excluded entirely.
- Removed participants' sheets that were already submitted still count.
- Compute from raw stored scores when reading. **Never store derived totals as the source of truth.**
- Display rounded to 2 decimals using the viewer's locale ("7,45" in Icelandic, "7.45" in English). Rank using the unrounded values.
- **Ties** [DECISION]: equal beer scores share a rank (standard competition ranking: 1, 2, 2, 4). The podium shows tied beers side by side on the same step.

### 5.3 Default template

Filled in using the host's UI language at creation time. Only the names differ.

| Icelandic | English    | Weight |
| --------- | ---------- | ------ |
| Útlit     | Appearance | 25     |
| Lykt      | Aroma      | 25     |
| Bragð     | Taste      | 50     |

### 5.4 Awards

Milestone 13. Light-hearted superlatives on the final screen, computed from data the app already stores: weighted totals, beer style and ABV, round `opened_at`, and sheet `submitted_at`, which keeps the first submit and is not changed by edits.

**Method.**

- A pure module, `packages/shared/src/awards.ts`: `computeAwards(input) → Award[]`. It is unit-tested like the scoring code.
- The server computes awards in `results.ts` and adds them to the host `results`, the `ResultsSnapshot` and the taster `final`. Clients only translate `kind` and format the numbers. Award texts should be playful, never harsh. Timestamps never leave the server.
- `Award = { kind, participantIds: string[], beerId?: string, style?: string, value: number, detail?: number }`. A tie lists every tied taster ("Anna & Siggi").

**Base numbers.**

- `t(p, b)`: taster `p`'s weighted total for beer `b`.
- `others(p, b)`: the mean of the **other** tasters' totals for `b`. Leaving `p` out makes "compared with the others" honest in small groups.
- `d(p, b) = t(p, b) − others(p, b)`, defined only when at least one other taster scored `b`. This is fair to late joiners, because it only compares beers the taster actually scored.

**Eligibility.**

- A taster qualifies for taster awards with **at least 3** `d` values, covering at least half of the revealed beers.
- Taster awards need **2 or more** eligible tasters; pair awards need 3 or more.
- Beer awards need **3 or more** sheets on the beer.
- An award whose condition isn't met is simply left out. A 1-beer tasting has no awards.

**Candidate awards.** Thresholds are starting values, to tune after a real tasting.

| Kind                    | Shown as (en)                               | Rule                                                                                                                                                                                                                                         |
| ----------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GROUP_FAVOURITE_STYLE` | The group's favourite style: Stout & porter | The style family with the highest average beer score, with the other styled beers' average beside it. Needs ≥ 3 different styles among the revealed beers and ≥ 2 tasters; a tie at the top gives no award. Shown first, and names no taster |
| `MOST_GENEROUS`         | Most generous: +1.2 vs the group            | Highest mean `d`, if above +0.25                                                                                                                                                                                                             |
| `TOUGHEST_CRITIC`       | Toughest critic: −0.9 vs the group          | Lowest mean `d`, if below −0.25                                                                                                                                                                                                              |
| `STYLE_FAN`             | Biggest IPA fan                             | For each style family with ≥ 2 revealed beers: the taster with the highest mean `d` on that family (≥ 2 of its beers scored), if ≥ +0.5. Shows at most the 2 families with the most beers                                                    |
| `CONTRARIAN`            | The contrarian                              | Highest mean \|`d`\|                                                                                                                                                                                                                         |
| `IN_TUNE`               | In tune with the group                      | Lowest mean \|`d`\|, if under 1.0 point                                                                                                                                                                                                      |
| `FULL_RANGE`            | Uses the whole scale                        | Largest standard deviation of own totals                                                                                                                                                                                                     |
| `FENCE_SITTER`          | Fence sitter                                | Smallest standard deviation of own totals, if below 0.6                                                                                                                                                                                      |
| `TASTE_TWINS`           | Taste twins: Anna & Siggi                   | Pair with the lowest mean \|`t(p,b) − t(q,b)`\| over ≥ 3 shared beers                                                                                                                                                                        |
| `POLAR_OPPOSITES`       | Polar opposites                             | Pair with the highest such difference                                                                                                                                                                                                        |
| `LONE_CHAMPION`         | Lone champion: gave Lava 9.1 (others 6.2)   | The single largest positive `d(p, b)`, if ≥ 1.5                                                                                                                                                                                              |
| `LIKES_IT_STRONG`       | Likes it strong                             | Highest Pearson correlation between own totals and ABV, if ≥ 0.6, over ≥ 4 beers whose ABV spans ≥ 2 percentage points. `LIKES_IT_LIGHT` for ≤ −0.6                                                                                          |
| `QUICK_DRAW`            | Quickest verdict: 48 s                      | Lowest median time from round open to first submit                                                                                                                                                                                           |
| `MOST_DIVISIVE_BEER`    | Most divisive beer                          | Beer with the highest standard deviation of totals                                                                                                                                                                                           |
| `CONSENSUS_BEER`        | Everyone agreed on                          | Beer with the lowest standard deviation of totals                                                                                                                                                                                            |

**Style families.** Style labels are only grouped for `STYLE_FAN` and the personal "favourite style":

- They are mapped by keyword to: IPA (incl. pale ale), Lager & pilsner, Stout & porter, Sour, Wheat, Belgian and Dark lager.
- Otherwise the label is used as-is. Beers without a style don't count.

**Wording** [DECISION]: on screen the comparison is phrased against **the group** ("+1.2 above the group average", "yfir meðaltali hópsins"), which reads better than "the others". The number is still `d`, measured against the other tasters only; the Excel file keeps that exact meaning.

**Selection for the dashboard.**

- Walk the table above in order and keep up to **6** awards that qualify.
- A taster is named in at most 2 of them, so the awards spread across the room.
- The rest are still in the Excel file.

**Phones.**

- **No awards** [DECISION]: they belong to the shared moment on the big screen, and a phone never receives another taster's scores ([§9.4](#94-authorization)).
- Personal facts, under "About your taste" ("Um smekkinn þinn"): "Compared with the group: +0.8 on average", "Your favourite style: Stout" (the family with your highest mean `d`, if at least 2 of its beers were scored and it beats your beers of other styles), and "Your taste twin: Siggi" ("Smakktvíburinn þinn"; needs 3 or more eligible tasters and a single closest one).
- They are only shown when the eligibility rules above are met.

**Presentation.**

- Below the ranking table, following the B style: hairline-separated rows, the award name in mono caps, the taster or beer in the display font, and a one-line evidence figure.
- A short staggered fade-in after the podium. No cards or badges.

---

## 6. Beer data

[DECISION] v1 uses **Vínbúðin** (the Icelandic state alcohol store, vinbudin.is) as the beer data source, **beer category only**, plus manual entry. Untappd and other categories (e.g. cider) are possible future additions ([§14](#14-future-features)). We have no Untappd API credentials.

### 6.1 Vínbúðin source: facts and caveats

- Vínbúðin has **no official/open API**. The site's own product search is backed by an undocumented ASMX web service:
  `GET https://www.vinbudin.is/addons/origo/module/ajaxwebservices/search.asmx/DoSearch?skip=0&count=99999&category=beer`
  Send the headers `Accept: application/json` and `Content-Type: application/json; charset=utf-8`. The response is `{ "d": "<JSON string>" }`. `JSON.parse(d)` gives `{ data: Product[], total: number }`.
- Reference implementation: the MIT-licensed npm package [`vinbudin`](https://github.com/valgeirb/vinbudin) (unofficial scraper). We use it as documentation of the endpoint and fields, **not** as a dependency.
- The endpoint must be called **server-side**, because of browser CORS. It can change or disappear without notice, and terms of use are unclear. This is acceptable for a private, low-volume test run. **Re-evaluate before opening the app to the public.**
- Relevant raw fields (PascalCase in the response; the `vinbudin` package camelCases them):

| Our field     | Vínbúðin field                                | Notes                                                                                                                                                                                                                        |
| ------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `externalId`  | `ProductID`                                   | Number. Stable product number.                                                                                                                                                                                               |
| `name`        | `ProductName`                                 |                                                                                                                                                                                                                              |
| `brewery`     | `ProductProducer`                             | Often the producer/importer company name (e.g. "Einfalt ehf."), not always the brewery's brand name.                                                                                                                         |
| `abv`         | `ProductAlchoholVolume`                       | Note the misspelling in the source.                                                                                                                                                                                          |
| `volumeMl`    | `ProductBottledVolume`                        |                                                                                                                                                                                                                              |
| `country`     | `ProductCountryOfOrigin`                      | Icelandic, lowercase (e.g. "ísland"). Capitalise for display.                                                                                                                                                                |
| `style`       | `ProductCategory.name` + `ProductTasteGroup2` | There is **no plain-text style field**. `ProductTasteGroup2` is a code (e.g. `BPALE`). Keep a small code → label map (is + en) for known codes and fall back to "Bjór"/"Beer".                                               |
| `description` | `ProductShortDescription`                     | Often empty or just repeats the name.                                                                                                                                                                                        |
| `priceIsk`    | `ProductPrice`                                | Stored but not shown by default.                                                                                                                                                                                             |
| `imageUrl`    | derived                                       | `https://www.vinbudin.is/Portaldata/1/Resources/vorumyndir/medium/{ProductID padded to 5 digits}_r.jpg` (`/original/` for high-res). The image may not exist, so the frontend must show a placeholder when it fails to load. |

- There is **no IBU** in this source.

### 6.2 Provider interface

```ts
interface BeerCatalogProvider {
  readonly id: 'vinbudin' | 'untappd';
  fetchAll?(): Promise<CatalogBeer[]>; // bulk-sync providers (Vínbúðin)
  search?(query: string): Promise<CatalogBeer[]>; // query-time providers (Untappd, future)
}
```

Manual entry is not a provider. It is always available in the UI and writes a `MANUAL` beer directly.

### 6.3 Design

- **Catalog sync** [DECISION]: the server downloads the full Vínbúðin beer list in one request and upserts it into a local `catalog_beers` table. The sync runs on startup when the data is older than 24 h, and then once a day. Host search queries our DB, never Vínbúðin directly.
- We write our own thin client with a **lenient** zod schema covering only the fields above. If the sync fails, it keeps the previous catalog and logs a warning.
- **Search** matches on name and producer, ignoring case and accents. Store a normalised search column (lowercase; á→a, é→e, í→i, ó→o, ú→u, ý→y, ð→d, þ→th, æ→ae, ö→o). Search inputs are normalised the same way.
- When a host adds a catalog beer to a room, its data is **copied** into the room's `beers` table (a snapshot). A running or finished tasting never depends on Vínbúðin or on the catalog. The host can edit any field of the snapshot.
- Adding a catalog beer already in the room is rejected (unique `room_id + source + external_id`).
- Manual entry fields: name (required), brewery, style, ABV, volume, country, IBU, description, image URL.
- **Spike result (2026-12-07):** the endpoint works as described.
  - It returned 488 beers in one ~700 kB response. Name, producer, ABV, volume and country are filled in for almost all of them.
  - `ProductShortDescription` is always just the name, so it is stored as null when it repeats the name.
  - `ProductTasteGroup2` is a style code (e.g. `NEIPA`, `ÁVAXTABJÓR`). The code → English label map lives in `apps/server/src/catalog/vinbudin.ts`, with `ProductTasteGroup` (e.g. `60LL` → Lager) as fallback; 44 beers have no code.
  - Countries come in Icelandic and lower case ("ísland"); the first letter is capitalised.
  - Product image URLs resolve. Images are linked from vinbudin.is, not copied.
  - The same beer often appears once per package (bottle, can, keg). The volume shown in search results tells them apart.
  - Re-check this from the Fly.io region when deploying (milestone 9).
- **Running the sync:** `CATALOG_SYNC=on|off` (default on, off in tests). It syncs at startup when the catalog is missing or older than 24 h, and re-checks hourly, so a failed sync retries within the hour. Search queries our `catalog_beers` table only, so it is not rate-limited.
- **In the create wizard:** the Beers step has a search box (debounced, 2+ characters) above the manual form. Added catalog beers keep `source`, `externalId` and `imageUrl` through Edit setup, and a beer already in the list shows "Added".
- **Images:** product images are shown on the dashboard's round view, the phone's beer header and the wizard lists. A missing or broken image falls back to a placeholder.
- **Background-free photos (milestone 8b):** Vínbúðin shoots every product on white. Clients load those photos through `GET /api/images/vinbudin/:productId` instead of vinbudin.is.
  - Stored data keeps the vinbudin.is URL; `displayImage()` in `packages/shared` maps it on display, so older rooms benefit too.
  - On the first request the server downloads the _original_ photo once and makes the background transparent (`apps/server/src/catalog/images.ts`, using `sharp`):
    - a flood fill from the image border through near-white pixels (all channels ≥ 238), so white parts inside the product, like labels or pale cans, are kept;
    - outline pixels fade by how white they are, so there is no halo on the dark theme;
    - the result is trimmed, capped at 800 px high and saved as WebP with alpha.
  - Typical cost is 60–110 ms once per product, and the result is 20–50 KB instead of 135–650 KB of JPEG.
  - Results are cached in `IMAGE_CACHE_DIR` (`/data/images` on Fly) and served with `cache-control: max-age=30 days, immutable`.
  - Concurrent requests share one download. At most 4 downloads to vinbudin.is run at a time.
  - Missing photos (Vínbúðin answers 200 with an empty body) are remembered for 10 minutes and return 404.
  - If cleaning fails, the original JPEG is passed through uncached.
  - Only numeric product IDs are accepted, so the endpoint can't be used to fetch arbitrary URLs.
  - Manually entered image URLs are loaded directly and keep the light panel behind them.

---

## 7. Architecture

### 7.1 Stack [DECISION — revisit only with good reason]

| Concern          | Choice                                                                                                      | Why                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Language         | TypeScript everywhere (strict)                                                                              | Shared types/validation between client and server.                              |
| Monorepo         | pnpm workspaces: `apps/web`, `apps/server`, `packages/shared`                                               | Single source of truth for schemas, state machine, scoring math.                |
| Frontend         | React + Vite, React Router, Tailwind CSS                                                                    | Simple SPA. Dashboard, taster portal, remote and results are in one app.        |
| i18n             | i18next + react-i18next; `Intl.NumberFormat` / `Intl.DateTimeFormat` for numbers and dates                  | Icelandic (default) + English from day one.                                     |
| Client state     | TanStack Query for REST; the live room is one `useRoomConnection` hook holding the latest snapshot per role | The socket pushes whole snapshots, so plain React state is enough (no Zustand). |
| Backend          | Node.js + Fastify                                                                                           | Lightweight, good TS support.                                                   |
| Realtime         | Socket.IO                                                                                                   | Rooms, auto-reconnect, fallbacks for flaky phone networks.                      |
| DB               | SQLite via Drizzle ORM (Postgres-compatible schema)                                                         | Single-node app, easy to host. Can move to Postgres if we ever scale out.       |
| Validation       | zod (in `packages/shared`)                                                                                  | Same schemas for client forms and server endpoints.                             |
| Password hashing | argon2id                                                                                                    | Room passwords are secrets. Random tokens are stored as sha256 hashes.          |
| Testing          | Vitest (unit/integration), Playwright (E2E, multi-context)                                                  |                                                                                 |
| Deploy artifact  | Single Docker image (server serves the built SPA)                                                           | Runs on Fly.io; see [§13](#13-hosting).                                         |

#### 7.1.1 Tooling notes (from milestone 1)

- **Node 24** (`.nvmrc`), **pnpm 10** (`packageManager` field).
- **No server build step.** The server and `packages/shared` run as TypeScript directly, using Node's built-in type stripping (`node src/index.ts`, `node --watch` in dev). The consequences:
  - Relative imports use explicit `.ts` extensions.
  - Only erasable syntax is allowed: no `enum`, `namespace` or constructor parameter properties (`erasableSyntaxOnly` in `tsconfig.base.json`).
  - `@beer/shared` is consumed as source (`exports: ./src/index.ts`) by both Vite and Node.
- **TypeScript is pinned to 6.0.x**, because typescript-eslint does not support TypeScript 7 yet.
- **better-sqlite3 is pinned to 12.x**, because 13.x has no prebuilt Windows binaries for Node 24 and would need a local C++ toolchain. Move to 13.x once its prebuilds exist.
- **Migrations:**
  - Generate with `pnpm db:generate --name <change>` after editing `apps/server/src/db/schema.ts`.
  - Commit the generated `apps/server/drizzle/` files.
  - They are applied automatically on server startup.
- **Socket.IO in web tests:** `socket.io-client` is replaced globally by a `FakeSocket` (`apps/web/src/test/fakeSocket.ts`), so tests push snapshots and inspect sent commands. Server socket tests use a real listening server with real clients (`apps/server/src/test/sockets.ts`).
- **SQLite runs in-process.** It is a file at `apps/server/data/` in development and a Fly volume in production. There is no separate database server or container.

### 7.2 Communication model

- **REST** for one-off actions that need a response before a socket exists: create room, join, pairing-code exchange, read-only results, catalog search, fetch snapshot.
- **WebSocket (Socket.IO)** for everything live. The server is **authoritative**: clients send _commands_, and the server validates them, mutates the DB, then **broadcasts fresh state snapshots** to the room.
- [DECISION] Broadcast **whole snapshots**, not diffs. Rooms are small (≤ ~30 tasters, ≤ 30 beers), so simplicity wins and reconnect logic comes for free.
- Snapshots are **role-filtered on the server**. This is a privacy boundary, not just a UI concern:
  - **Host snapshot** (dashboard and host remotes):
    - Includes the full lineup, including upcoming and skipped beers (needed for "Next up" and skipping).
    - Includes participants with online state, paired remotes, and every taster's scores for revealed rounds.
    - For an `OPEN` round, individual scores are reduced to "submitted: yes/no".
    - Comments only with revealed sheets.
  - **Taster snapshot:**
    - Room info, the current beer, criteria, and the taster's **own** sheets (including their comment or note).
    - For revealed rounds, only the group aggregates (beer score, per-criterion averages, number of scores). The group ranking appears only when `FINISHED`.
    - **Never** other tasters' individual scores or comments, and no future beers. Comments are for the big screen.
    - A phone holding both a taster token and a host remote token receives both snapshots. The UI keeps them separate: the host controls bar does not render the per-taster score table.
  - **Results snapshot** (read-only, `FINISHED` rooms, code + password): the same as the host's final view (podium, ranking, per-taster table with comments).
- A single server process holds the Socket.IO server. No Redis adapter is needed.

### 7.3 Repository layout

```
apps/
  web/                  React SPA
    src/routes/         see §11.1
    src/features/       create-room, lobby, dashboard, taster, remote, results, my-tastings
    src/i18n/           is.json (default), en.json
    src/lib/socket.ts   connection + snapshot store
    src/lib/storage.ts  tokens + "My tastings" (localStorage, try/catch wrapped)
  server/
    src/http/           Fastify routes
    src/ws/             Socket.IO handlers (thin: auth → command → broadcast)
    src/domain/         room service; uses shared state machine + scoring
    src/db/             Drizzle schema, migrations, repositories
    src/catalog/        BeerCatalogProvider implementations, sync job, search
    src/jobs/           catalog sync, cleanup, backups
packages/
  shared/
    src/schemas.ts      zod schemas (room config, criteria, score sheet, commands)
    src/scoring.ts      constants, weightedTotal, beerScore, ranking (pure functions)
    src/stateMachine.ts transitions + guards (pure functions)
    src/types.ts        snapshot types (HostSnapshot, TasterSnapshot, ResultsSnapshot)
    src/errors.ts       error codes (translated client-side, never server-side)
docs/
  DESIGN.md             this file
```

---

## 8. Data model

SQLite tables (Drizzle). IDs are ULID strings. Timestamps are UTC ISO strings.

```
rooms
  id               pk
  code             unique, 6 chars from "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" (no 0/O/1/I)
  name
  password_hash    argon2id
  host_token_hash  sha256
  status           LOBBY | IN_PROGRESS | FINISHED
  order_mode       MANUAL | RANDOM
  theme            STANDARD | CHRISTMAS   (default STANDARD; §11.7)
  current_round_index   nullable int
  created_at, started_at, finished_at
  last_activity_at  (milestone 11)

criteria
  id, room_id fk, name, weight (int), position (int)

beers                         -- snapshot of beer data, owned by the room
  id, room_id fk
  source           VINBUDIN | MANUAL       (UNTAPPD later)
  external_id      nullable (e.g. Vínbúðin ProductID)
  name, brewery, style, abv, volume_ml, country, ibu, description, image_url   (all but name nullable)
  config_position  int   -- order as configured by the host
  tasting_position int?  -- final order, set at start() (= config_position if MANUAL, shuffled if RANDOM)
  skipped          bool default false
  unique(room_id, source, external_id) where external_id is not null

participants
  id, room_id fk, display_name, token_hash
  joined_at, last_seen_at
  removed_at       nullable (removed tasters are not waited for; their submitted sheets still count)
  unique(room_id, lower(display_name))

host_remotes
  id, room_id fk, token_hash, label (e.g. device hint), created_at, last_seen_at, revoked_at

pairing_codes                 -- single-use, short-lived
  id, room_id fk
  purpose          HOST_REMOTE | RELINK
  participant_id   fk, nullable (set for RELINK)
  code_hash        sha256
  expires_at       created_at + 2 min
  used_at          nullable

rounds
  id, room_id fk, beer_id fk, index int
  status           OPEN | REVEALED | SKIPPED
  opened_at, revealed_at, reopened_count
  unique(room_id, index)

score_sheets
  id, round_id fk, participant_id fk
  note             nullable text: the taster's comment (≤ 80 chars), shown after the reveal
  submitted_at, updated_at
  unique(round_id, participant_id)

scores
  sheet_id fk, criterion_id fk, value (real; 1–10, multiple of 0.5)
  pk(sheet_id, criterion_id)

catalog_beers                 -- cached Vínbúðin catalog (not room data)
  source, external_id      pk(source, external_id)
  name, brewery, style_code, abv, volume_ml, country, description, image_url, price_isk
  search_text      normalised name + producer
  available        bool (false if missing from the latest sync)
  synced_at
```

Notes:

- Rounds are created lazily when opened.
- Score values are validated on the server: within `[1, 10]` and a multiple of `0.5`. All multiples of 0.5 are exact in floating point.
- `skipCurrent` deletes the round's sheets and scores, and sets the round to `SKIPPED` and the beer to `skipped`.

---

## 9. Security & identity

### 9.1 Room creation gate

- [DECISION] During the testing phase, creating a room requires the **creator passcode**. It is set as the `CREATOR_PASSCODE` Fly secret and sent as the `X-Creator-Passcode` header on `POST /rooms`.
- **If the variable is unset, creation is open to everyone.** Opening the app up later means removing the secret, with no code change.
- Compare with a constant-time comparison. Wrong attempts are rate-limited per IP (e.g. 5/min).

### 9.2 Credentials [DECISION: no accounts in v1]

| Credential        | Issued by                                           | Grants                             | Lifetime                                                                |
| ----------------- | --------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------- |
| Host token        | `POST /rooms`                                       | Host control                       | Permanent for the room                                                  |
| Host remote token | Exchanging a `HOST_REMOTE` pairing code             | Host control                       | Until revoked                                                           |
| Participant token | `POST /join`, or exchanging a `RELINK` pairing code | Taster actions for one participant | Until re-linked (re-link replaces the hash, invalidating the old token) |
| Pairing code      | Host command                                        | One exchange                       | 2 minutes, single use                                                   |

- All tokens are 32 random bytes (base64url). Only sha256 hashes are stored. Pairing codes are equally random, because they are put into QR URLs, never typed.
- Tokens are stored in `localStorage` keyed by room code. They are sent as `Authorization: Bearer` (REST) and in the Socket.IO handshake `auth`.
- Pairing and re-link URLs carry the code in the URL **fragment** (`/pair#c=…`) so it never reaches server logs. The client posts it to the exchange endpoint.
- Pairing QR codes are shown only on an explicit click, because the dashboard is a shared screen. They disappear when used or expired.
- The room password is hidden on the dashboard unless the host toggles it on.
- **Room password on the host device** [DECISION]:
  - The server only stores the argon2id hash, so it can never show the password.
  - The creating device keeps the plain password in `localStorage` for the lobby's "show" toggle.
  - The host link carries it in the fragment (`#t=<token>&p=<password>`), so a second host device can show it too.
  - A device without it shows "only visible on the device that created the tasting".
- **Client IP for rate limits:** set `TRUST_PROXY=true` on Fly.io so `X-Forwarded-For` is used.

### 9.3 Join rules

- Code + password must match. Display name: 1–24 chars, trimmed, unique in the room (case-insensitive). On a conflict, return a clear error. A taster whose device died uses re-link, not their old name.
- Rate-limit join and results-view attempts per IP and per room code (e.g. 10/min) to stop password guessing.
- Joining is allowed in `LOBBY` and `IN_PROGRESS`. Late joiners start from the current round and aren't expected to score earlier beers. In `FINISHED`, the join form redirects to the read-only results.
- Max 50 participants per room.

### 9.4 Authorization

- Host commands accept the host token or a non-revoked host remote token, and reject participant tokens.
- A taster can only write their own sheet, and only for the currently `OPEN` round.
- Snapshot filtering ([§7.2](#72-communication-model)) is covered by tests. A taster must never receive another taster's scores or comments. Host and results snapshots carry comments only for revealed rounds.

### 9.5 Data retention [DECISION]

- `FINISHED` rooms: kept indefinitely, read-only.
- `LOBBY` rooms never started: deleted 7 days after creation.
- `IN_PROGRESS` rooms with no activity for **30 days**: deleted by the hourly clean-up job (milestone 11). Activity means any host command or sheet submit. It is tracked in a new `rooms.last_activity_at` column, which the migration backfills with the latest of `started_at`, round `opened_at` and sheet `updated_at`.
- Expired `pairing_codes` are purged daily.
- Cancelled rooms ([§3.7](#37-cancel-a-tasting-milestone-11)): deleted immediately.

---

## 10. API contract

### 10.1 REST (`/api`)

| Method & path                        | Auth                                                        | Body / result                                                                                                                                 |
| ------------------------------------ | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /creator`                       | —                                                           | `{ passcodeRequired }` — the create page uses it to decide whether to ask for the passcode                                                    |
| `POST /creator/verify`               | — (rate-limited)                                            | `{ passcode }` → 204, or 401 `BAD_CREATOR_PASSCODE`. Lets the create page check the passcode before the wizard                                |
| `POST /rooms`                        | creator passcode (if gated)                                 | `CreateRoomInput` → `{ code, hostToken }`                                                                                                     |
| `PATCH /rooms/:code`                 | host                                                        | partial config (only in LOBBY) → `HostSnapshot`                                                                                               |
| `GET /rooms/:code/snapshot`          | host, remote or taster                                      | role-filtered snapshot(s)                                                                                                                     |
| `POST /rooms/:code/join`             | —                                                           | `{ password, displayName }` → `{ participantToken, participantId }`, or `ROOM_FINISHED`                                                       |
| `POST /rooms/:code/results`          | password, or a host/taster token of the room (rate-limited) | `{ password }` (body optional with a token) → `ResultsSnapshot` (only when FINISHED, else 409 `INVALID_STATE`)                                |
| `DELETE /rooms/:code`                | host or remote                                              | 204; only in LOBBY / IN_PROGRESS, else 409 `INVALID_STATE` (milestone 11)                                                                     |
| `POST /rooms/status`                 | a token per code                                            | `{ rooms: [{ code, token }] }` (max 50) → `{ rooms: [{ code, status \| 'GONE' }] }`; a bad token counts as `GONE` (milestone 11)              |
| `GET /rooms/:code/export.xlsx?lang=` | host or remote                                              | The Excel file ([§3.4](#34-final-results)); only when FINISHED. The client fetches it with the bearer token and saves the blob (milestone 12) |
| `POST /pair`                         | —                                                           | `{ code }` → `{ roomCode, kind: 'HOST_REMOTE', remoteToken }` or `{ roomCode, kind: 'RELINK', participantToken, participantId }`              |
| `GET /catalog/search?q=`             | —                                                           | `{ beers: CatalogBeer[] (max 20), syncedAt }`; `syncedAt: null` means no catalog yet                                                          |
| `GET /health`                        | —                                                           | `{ ok: true, catalogSyncedAt }`                                                                                                               |

Errors use a uniform shape: `{ error: { code: 'ROOM_NOT_FOUND' | 'BAD_PASSWORD' | 'BAD_CREATOR_PASSCODE' | 'NAME_TAKEN' | 'ROOM_FINISHED' | 'PAIRING_EXPIRED' | 'INVALID_STATE' | 'VALIDATION' | 'RATE_LIMITED' | …, message } }`. The client translates codes; `message` is an English developer hint only.

### 10.2 Socket.IO

Namespace `/`. Handshake auth: `{ code, tokens: { host?, remote?, participant? } }`. The server validates each token and joins the socket to the role rooms it qualifies for: `room:<code>:host` and/or `room:<code>:p:<participantId>`. Snapshots are sent per role room.

**Client → server commands** (each with an ack callback `{ ok } | { ok: false, error }`):

| Event                    | Role   | Payload                                                                                            |
| ------------------------ | ------ | -------------------------------------------------------------------------------------------------- |
| `host:start`             | host   | `{}`                                                                                               |
| `host:reveal`            | host   | `{ roundIndex, force: boolean }` (`force` required when not all have submitted)                    |
| `host:reopen`            | host   | `{ roundIndex }`                                                                                   |
| `host:nextBeer`          | host   | `{ roundIndex }` (the round being left)                                                            |
| `host:skipUpcoming`      | host   | `{ beerId }`                                                                                       |
| `host:skipCurrent`       | host   | `{ roundIndex }` _(nice-to-have)_                                                                  |
| `host:endTasting`        | host   | `{ roundIndex }`                                                                                   |
| `host:revealFinal`       | host   | `{}`                                                                                               |
| `host:removeParticipant` | host   | `{ participantId }`                                                                                |
| `host:createPairingCode` | host   | `{ purpose: 'HOST_REMOTE' }` or `{ purpose: 'RELINK', participantId }` → ack `{ code, expiresAt }` |
| `host:revokeRemote`      | host   | `{ remoteId }`                                                                                     |
| `taster:submitSheet`     | taster | `{ roundIndex, scores: { [criterionId]: number }, note?: string }` (create or replace while OPEN)  |

**Implementation status:** every command above is handled by the server and has UI, except `host:skipCurrent`, which has no UI yet (milestone 10, nice-to-have).

**Snapshot details (from milestone 5):**

- `round.reopened` is true while a reopened round is open again, so phones can show the "Round reopened" banner.
- `progress` counts only beers actually tasted: `position` is the current beer among non-skipped rounds, and `total` is non-skipped rounds plus the remaining beers.

**Results (from milestone 6):**

- The host snapshot carries `results` (ranking + every sheet with its shared comment) once FINISHED.
- The taster snapshot carries `final`: the ranking without per-criterion averages, plus that taster's own sheets and notes.
- Ties keep tasting order within a shared rank.

**Cancel, export and awards (milestones 11–13):**

- `results.awards` (host and results snapshots) lists every award that qualified, with its numbers; clients pick the 6 to show with `selectAwards`. The taster `final` carries only `personal` stats, shown under the heading "About your taste" ("Um smekkinn þinn").
- Contrarian / In tune and Taste twins / Polar opposites are only given in pairs, so they never name the same thing twice. Fence sitter is skipped if it would go to the Full range winner. Lone champion and the taster awards need 2 or more eligible tasters.
- The Excel file is built with `exceljs`, loaded on first use. Award names and the meaning of each number are translated on the server (`export/workbook.ts`).
- Every socket also joins `room:<code>`, which `roomCancelled` is sent to.

**Pairing and revocation (from milestone 7):**

- `host:createPairingCode` returns `{ code, expiresAt }` as ack `data`.
- `POST /pair` answers an expired, used or unknown code with 410 `PAIRING_EXPIRED`. Those failures are rate-limited at 10 per minute per IP.
- Remotes get a device label from the User-Agent (`iPhone`, `Android`, …), shown in the dashboard's remotes list.
- On revoke or re-link, the server sends `credentialRevoked { kind }` to the affected sockets and disconnects them. The client drops that token and reconnects with any tokens it still has.
  - A host phone that is also a taster keeps tasting after its remote is revoked.
  - A re-linked-away phone shows "This device is no longer linked to <name>".
- The dashboard can be opened with a remote token too. "Copy host link" is then hidden, because it would hand out the remote token, not the host token.
- The clean-up job (§9.5) runs at startup and then hourly, in-process.

**Server → client:**

| Event               | Payload                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| `snapshot`          | `{ role: 'host'                                                                                  | 'taster', data }` (sent on connect and after every mutation) |
| `presence`          | `{ participantId, online }` (a cheap update; also reflected in the next snapshot)                |
| `credentialRevoked` | `{}` (remote revoked or participant re-linked elsewhere; the client drops that token)            |
| `roomCancelled`     | `{}` (the room was deleted; the client forgets it and shows the cancelled screen) (milestone 11) |

---

## 11. Frontend

### 11.1 Routes

| Route                      | Who                                   | Device                                                                  |
| -------------------------- | ------------------------------------- | ----------------------------------------------------------------------- |
| `/`                        | anyone                                | Landing page: "Create tasting" / "Join tasting" + **My tastings** list. |
| `/create`                  | host                                  | Desktop-first, responsive.                                              |
| `/join`, `/join/:code`     | taster                                | Mobile-first.                                                           |
| `/pair` (code in fragment) | remote / re-linked taster             | Exchanges the pairing code, stores the token, redirects.                |
| `/room/:code/host`         | host                                  | Shared big screen. Lobby → round → reveal → results.                    |
| `/room/:code/taste`        | taster (+ optional host controls bar) | Mobile. Waiting → scoring → submitted → round result → final.           |
| `/room/:code/remote`       | host remote without a taster identity | Mobile. Host controls only.                                             |
| `/room/:code/results`      | anyone with code + password           | Read-only final results.                                                |

The route component picks the sub-view from the latest snapshot. The UI is a pure function of the snapshot.

### 11.2 Language & formatting [DECISION]

- Icelandic (`is`) is the default. English (`en`) is available through a toggle on every screen.
- The choice is per device and stored in `localStorage`. The dashboard and each phone can differ.
- All UI strings live in `src/i18n/{is,en}.json` from milestone 1. No hard-coded user-facing text.
- Numbers and dates use `Intl` with the active locale.
- Host-entered text (room name, criteria, beer fields) and Vínbúðin data are shown as-is.

### 11.3 Dashboard (host, shared screen)

- **Lobby:**
  - Big room code, and the password (hidden by default, with a toggle to show it).
  - A **join QR** linking to `/join/:code`, with the prompt "Tasting too? Scan with your phone."
  - A live list of joined tasters with online dots.
  - **Control from phone**, **Start tasting** (disabled with 0 tasters), and an edit-config link.
- **Round open:**
  - Beer card: image with a placeholder fallback, name, producer, style, ABV, volume, country, description.
  - Progress "Beer 3 / 8".
  - Taster grid: ✓ / … for submission state, greyed out when offline. Tapping a taster gives **Re-link device** and **Remove**.
  - The **Reveal** button ([§3.3](#33-running-the-tasting)).
- **Round revealed:**
  - Beer score (large), per-criterion averages (bar chart), and a per-taster table (name, each criterion, weighted total).
  - **Next up: <beer>**.
  - **Next beer** / **Reveal final results**, **Reopen**, and **Skip** actions.
- **Lineup panel** (collapsible): remaining beers, each with a **Skip** action, plus **End tasting now**.
- **Final:** podium animation, then the full ranking table.
- Designed to be readable on a TV across a room: large type, high contrast, no hover-only controls.

### 11.4 Taster portal

- Large touch targets. For each criterion: the name, the weight shown subtly (e.g. "Bragð · 40%"), and an input.
- [DECISION] The input is a **slider + numeric readout** from 1 to 10 snapping to 0.5, with **no default value**. Untouched means unscored, and an unscored slider shows an empty track with no thumb, so nothing looks pre-selected; the first tap or drag sets the score.
- **Comment** [DECISION, milestone 14]: an optional one-line field (≤ 80 chars), labelled "Comment — shown on the TV after the reveal". It replaced the private tasting note, which added little. The `score_sheets.note` column holds it.
- The running total and the **Submit** button share a solid bar pinned to the bottom of the screen, so neither covers the form. Submit shows "3 / 5 scored" until every criterion is scored. After submitting, an **Edit** button is available until the reveal.
- **Round reopened:** a banner appears and the sheet returns to edit mode.
- **Round revealed:** own scores + own total + own comment, next to the group beer score and per-criterion averages. "See the big screen for everyone's scores."
- **Final:** group ranking + personal ranking with their comments.
- Unsubmitted draft values (scores + comment) are kept in `localStorage` per round.
- The Screen Wake Lock API is requested while in a room (best-effort).
- **Host controls bar** (only if the device holds a host remote token): a compact, collapsible bar with the current context-appropriate action (Start / Reveal (n/m) / Next beer / Reveal final). Less frequent actions (Reopen, Skip, End, Remove) are in a menu, and destructive ones ask for confirmation.

### 11.5 Connection UX

- A small persistent indicator shows when the socket is disconnected ("Tengist aftur…" / "Reconnecting…"). Commands are disabled while offline.
- On reconnect the snapshot is the truth, and local UI state resets to it (except taster drafts).
- On `credentialRevoked` the client drops that token. A re-linked-away taster sees "This device is no longer linked to <name>."

### 11.6 Visual style [DECISION]

Reference mockups: the "Design (B)" page of the [Beer Tasting UI canvas](https://claude.ai/artifact/1BpriJPGSG45J1uQYLTdRS). The "Old direction (A)" page was rejected.

The concept is a **tap-list board / printed score sheet**: dark, flat, typographic and number-led.

- **No cards, pills or badges.** Separate content with 1px hairline rules (`#2C2A27`) and alignment, not boxes or background fills.
- **Corners:** square or nearly square (`border-radius: 3px` on buttons and inputs, 0 elsewhere).
- **Typography** (all from Google Fonts):
  - **Big Shoulders** (700–800, uppercase): beer names, the room code, screen titles, the big beer score. It's a condensed signage face.
  - **IBM Plex Mono**: every number (scores, weights, counts, "Beer 03 of 08", "No. 03") and small labels. Numbers line up in columns.
  - **IBM Plex Sans** (400–600): body text, taster names, buttons.
- **Colour tokens:**

| Token       | Hex       | Use                                                             |
| ----------- | --------- | --------------------------------------------------------------- |
| `bg`        | `#121110` | Page background                                                 |
| `text`      | `#ECE8E1` | Primary text                                                    |
| `text-2`    | `#C9C3BA` | Secondary text                                                  |
| `muted`     | `#9A948B` | Labels, metadata                                                |
| `faint`     | `#8A847B` | Offline / disabled (the lowest-contrast text allowed)           |
| `rule`      | `#2C2A27` | Hairlines                                                       |
| `border`    | `#3A3733` | Button and input outlines                                       |
| `surface`   | `#24221F` | Disabled button fill, rare                                      |
| `accent`    | `#E8A33D` | **Only** for scores, the primary action, and focus/active state |
| `on-accent` | `#17120A` | Text on the accent colour                                       |

- **Amber is scarce.** If more than a few things on a screen are amber, the accent has lost its meaning.
- **Copy:** plain, sentence case, no exclamation marks or cheerleading. Small labels are mono in sentence case, not uppercase with letter-spacing.
- **Icons:** almost none. Prefer words; use a text arrow (→) on primary buttons.
- **Primary buttons:** a full-width amber block with the label left-aligned and an arrow right-aligned.
- **Tables:** the reveal screen is one score-sheet table (tasters × criteria + total), with a final "Average" row separated by a 2px `text`-coloured rule.

### 11.7 Christmas theme

A room-level option, ticked on the wizard's Details step ("Jólaþema") and editable in the lobby with Edit setup. It is stored as `rooms.theme` and sent in `room` of every snapshot, so the TV, phones, remotes and the results page all follow it. The wizard previews it as soon as it is ticked.

- **Tokens only:** `useRoomTheme` sets `data-theme="christmas"` on `<html>`, and `index.css` redefines the colour tokens under it. The background (`bg`) stays the standard `#121110`. Layout, typography and copy stay the same.

| Token       | Christmas | Note                                                      |
| ----------- | --------- | --------------------------------------------------------- |
| `text`      | `#EEF1EC` |                                                           |
| `text-2`    | `#C9D6CD` | Pale sage                                                 |
| `muted`     | `#8FA898` | Sage grey                                                 |
| `faint`     | `#7A9384` |                                                           |
| `rule`      | `#2A4234` | Pine hairline                                             |
| `border`    | `#2F5A40` | Pine green                                                |
| `surface`   | `#234431` | Dark pine                                                 |
| `accent`    | `#E35D66` | Christmas red (`#C8343F`) lifted to stay readable as text |
| `on-accent` | `#121110` |                                                           |

- **Decoration:** the bottle mark wears a Santa hat. The shared screen gets slow snowfall (static under `prefers-reduced-motion`) and a row of pines along the bottom edge in pine green, dark pine, light pine (`#3F7352`) and Christmas red. Phones get the colours only.

---

## 12. Testing strategy

- **Unit (Vitest, `packages/shared`):**
  - Scoring math: weights, rounding, ties, skipped beers, removed participants.
  - Weight-sum and score value validation.
  - Every state machine transition and guard: reveal/force, reopen, skip upcoming/current, end early, revealFinal with all skipped.
  - The shuffle produces a permutation.
- **Integration (server):** REST + Socket.IO against an in-memory SQLite.
  - Full run: create (with/without passcode gate) → join ×3 → start → submit → reveal → reopen → reveal → next → skip → end → revealFinal.
  - Pairing: remote pairing + revocation; re-link invalidates the old token; expired and reused codes are rejected.
  - Authorization negatives: taster calling host commands, wrong round index, submit after reveal, bad password, duplicate name, duplicate catalog beer.
  - **Snapshot privacy:** a taster snapshot never contains other tasters' scores or comments; host/results snapshots never contain open-round values.
- **Catalog:** the Vínbúðin client is tested against a recorded fixture (including malformed/extra fields). Search normalisation is tested with Icelandic names. CI never hits vinbudin.is.
- **i18n:** a test asserting `is.json` and `en.json` have identical key sets.
- **E2E (Playwright, `e2e/`):** one desktop host + two phone-sized tasters run a full 2-beer tasting against the built SPA and the real server: create, join, score with a comment, reveal (the comment shows on the dashboard), a phone reloading mid-round and keeping its draft, final podium and ranking, and the results page. `E2E_SCREENSHOTS=<dir>` saves every screen for visual review. Pairing and re-link are covered by component tests plus real-socket server tests.

---

## 13. Hosting

Constraints that come from the architecture:

- One long-running Node process holding WebSocket connections. This rules out pure serverless/edge functions unless the realtime layer is redesigned.
- A persistent disk for SQLite.
- Outbound HTTPS to vinbudin.is once a day.
- Very spiky, low usage. Cost should be close to zero when idle, and the instance must **never** sleep or cold-start during a tasting.
- HTTPS is required: phones need it for the Wake Lock API, and it protects room passwords and tokens.

### 13.1 Decision [DECISION]: Fly.io, single machine + volume

Alternatives considered: Railway, Render, a self-managed VPS (Hetzner + Caddy), a home server behind Cloudflare Tunnel, and Cloudflare Workers + Durable Objects. Fly.io was chosen because:

- It runs our Docker image as-is.
- It supports WebSockets and persistent volumes.
- It provides HTTPS automatically.
- It has EU regions close to Iceland.
- It costs a few USD/month with no server maintenance.

### 13.2 Setup

Files: `Dockerfile`, `.dockerignore`, `fly.toml`, `.github/workflows/{ci,deploy}.yml`. Step-by-step deploy instructions are in the README.

- **Image:** a multi-stage build, ~415 MB.
  - It builds the SPA, installs only the server's production dependencies, and runs `node src/index.ts` (no build step for the server).
  - It runs as root, because Fly volumes are mounted root-owned.
- **Exactly one machine.** Socket.IO state and SQLite live in one process. `auto_stop_machines = "off"`, `min_machines_running = 1`.
- **Region:** `arn` (Stockholm). Check with `fly platform regions`. Size `shared-cpu-1x`, 512 MB RAM.
- **Port:** 8080, with `force_https`. HTTPS is needed for the Wake Lock API and to protect passwords and tokens.
- **Environment (set in the image and `fly.toml`):** `TRUST_PROXY=true`, `DATABASE_PATH=/data/beer-tasting.db`, `BACKUP_DIR=/data/backups`. Migrations run at startup.
- **Secrets:** `CREATOR_PASSCODE` (unset means open creation).
- **Volume:** `data`, 1 GB, mounted at `/data`.
- **Health check:** `GET /api/health` every 30 s.
- **Backups:**
  - Fly's daily volume snapshots (verify they are enabled and the retention).
  - In-app: `jobs/backup.ts` checks hourly and writes one `VACUUM INTO` copy per UTC day to `/data/backups`, keeping 7.
  - Both live on the same volume. For an off-machine copy, consider Litestream later.
- **CI and deploys:**
  - The `CI` workflow runs `pnpm check` and the build, the Playwright suite, and a Docker build.
  - The `Deploy` workflow runs `flyctl deploy --remote-only` after CI succeeds on `main`, using the `FLY_API_TOKEN` secret, and can also be started by hand.
  - **Avoid deploying during a tasting:** clients reconnect and resync, but there is a brief interruption.
- **Domain:** `<app>.fly.dev` for now; `fly certs add` for a custom domain later.
- **Before the first real tasting:** confirm the Vínbúðin catalog sync works from the Fly region (`/api/health` shows `catalogSyncedAt`).

## 14. Future features

Not in v1. Kept here so v1 design choices don't block them.

- **Accounts** (prerequisite for the next two): today nobody has an account, and a taster is only a name inside one tasting. Hall of fame and taste profiles need a way to recognise the same person and the same group across tastings. Likely shape: sign-in with an email link (no passwords); a taster can link their name in a tasting to their account, opt-in; a host can create a **group** ("Jólabjórshópurinn") that tastings belong to. Things to decide then: what is visible to whom across tastings, deleting an account and its links, and whether anonymous joining stays the default (it should).
- **Hall of fame:** an all-time ranking of beers across a group's tastings ("Besti jólabjórinn 2024–2026"), with each beer's best score, how often it was tasted and its average. Beers are matched by Vínbúðin product number; manually added beers by name. Needs groups (above).
- **Taste profile:** a person's history across tastings: favourite styles over time, how generous they are compared with the group, their usual taste twin, and their best guesses from blind tastings. Needs accounts (above).
- **Open room creation:** remove `CREATOR_PASSCODE`. Before doing so, re-evaluate the Vínbúðin terms of use, abuse limits, and storage growth.
- **Untappd integration:** as a `BeerCatalogProvider` with `search()`, if API credentials become available. Requires Untappd attribution, and must respect their rate limit (~100 calls/hour) through caching.
- **More catalog categories** (cider, mead, etc.) from Vínbúðin.
- **Configurable score scale** per room.
- **Export results as an image** (a shareable podium card). The Excel export is planned for milestone 12.
- **Awards revealed one by one** by the host, like the podium, if a plain list turns out to be too quiet.

---

## 15. Open questions

Decide with the owner before or while implementing the affected milestone. Record the answer in the relevant section and remove it from this list.

For milestone 15 (blind tasting):

1. **Does the lineup stay visible to tasters?** Guessing the beer needs a list to pick from. The proposal: phones show the lineup's names (not their order) in the lobby and in the guess list. The alternative is a free-text guess, which is much harder to check.
2. **What about the host, who knows the order?** The host is also a taster and pours the beers. The proposal: with random order the host only sees the current beer on their remote, not the whole order; their guesses still count, on trust. The alternative: the host's guesses are left out of the guessing game.
3. **Guess options:** the proposal is both "which beer" and "ABV", each optional per taster. Is ABV guessing worth having, or just the beer?

---

## 16. Implementation plan (milestones)

Each milestone should end in a working, tested slice.

1. **Scaffold:** pnpm monorepo, strict TS, ESLint/Prettier, Vitest, Fastify + Vite dev setup with proxy, Drizzle + SQLite migrations, `/health`, **i18n setup (is/en) and language toggle**, "My tastings" storage helper.
2. **Shared domain:** zod schemas, scoring constants and functions, full state machine (including reveal/force, reopen, skip, end), with full unit tests.
3. **Create room:** creator passcode gate, `/create` wizard (details, manual beers, criteria with 100% validation and the localised template, order), `POST /rooms`, host token handling.
4. **Join + lobby:** `PATCH /rooms/:code` + "Edit setup" (reusing the create wizard; deferred from milestone 3), `/join`, `POST /join`, Socket.IO auth, role-filtered snapshots, live lobby list on the dashboard, join QR code.
5. **Tasting loop:** start (including shuffle), taster scoring UI with notes, submit/edit, host-triggered reveal (with force), reopen, next beer + "Next up", own-only taster reveal view.
6. **Final results:** revealFinal, ranking with ties, podium (including small lineups), taster group + personal results, read-only results page, finished-room join redirect.
7. **Host remote & resilience:** pairing codes, host remote pairing/revocation + controls bar, re-link, reconnect, draft persistence, presence/offline greying, remove participant, skip upcoming, end tasting now, rate limiting, cleanup jobs.
8. **Beer catalog:** endpoint spike, Vínbúðin client + daily sync (beer only), `catalog_beers`, search API + search UI in `/create`, duplicate prevention, image fallback. (Can be pulled earlier, since it is independent of milestones 4–7.)
9. **Polish & deploy:** big-screen styling, accessibility pass, Dockerfile, `fly.toml`, E2E suite in CI, GitHub Actions deploy to Fly.io, backup job.
10. **Nice-to-have:** skip current beer ([§3.3](#33-running-the-tasting) step 10). Can be dropped without affecting anything else.
11. **Cancel & tidy tastings** ([§3.6](#36-my-tastings), [§3.7](#37-cancel-a-tasting-milestone-11)): `DELETE /rooms/:code`, the `roomCancelled` event and the cancelled screen, cancel actions on the dashboard, the remote and My tastings, `POST /rooms/status` to refresh the list, Remove from list, and the 30-day clean-up of inactive IN_PROGRESS rooms (`rooms.last_activity_at` + migration).
12. **Excel export** ([§3.4](#34-final-results)): `exceljs` on the server (lazy-loaded so startup stays fast), `GET /rooms/:code/export.xlsx` with the five sheets, and download buttons on the final dashboard, the remote and the results page. Tests open the generated file and check its sheets, numbers, and that no notes are included.
13. **Awards** ([§5.4](#54-awards)): `awards.ts` with unit tests for each rule, eligibility and ties; awards in the host, results and taster snapshots; the dashboard and results-page section; personal stats on phones; and the Awards sheet in the export (so 12 before 13, or the sheet is added in 13).

14. **Shared comments** ([§11.4](#114-taster-portal)): a one-line comment field on phones; comments under each taster's name on the revealed score sheet, the results page and in the Excel Scores sheet; the 80-character limit in the shared schema. Notes written while testing before this change are shown as comments too.

15. **Blind tasting and guessing** ([§3.8](#38-blind-tasting-and-guessing-milestone-15)): `rooms.blind_mode` and the guess options, `score_sheets.guess_beer_id` / `guess_abv` (migration); blind filtering in taster snapshots with tests that no identity leaks before the reveal; "Bjór #N" on the TV and phones, the pour hint on the remote; guess inputs on the phone; ✓/✗ at the reveal; the Guessing game leaderboard and the two awards; Excel columns and sheet.

Milestones 1–9, 8b and 11–14 are done. Milestone 10 is still open, and milestone 15 is planned.
