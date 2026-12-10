# Fixes & Open Items

- [~] **Free → Pro upgrade hooks, each backed by an observation (2026-11-12).** Built: minute-level "found 7m ago" (only on our own `firstSeenAt` clock) and "confirmed live 12m ago"; the after-row-20 block counting the real hidden rows (`lib/feed-hidden.ts`) with three redacted stubs that carry no title in the HTML; locked-score teaser counts (`presentFit` `lockedCounts`, names never sent); the live pulse strip on explore/pricing and a public `/live` source ledger (`lib/live-pulse*.ts`); a per-listing receipt (`lib/listing-receipt*.ts`); a tracker "saved listings close within 7 days" line; `surface` on `upgrade_prompt_viewed`. Full table and refusals in `docs/free-pro-plans.md` §11. Verified on the live corpus signed out at 390px: hidden block reads 25,380 hidden / 621 closing within 14 days / 258 found in 24h, and SQL agrees (630 and 264 across all 25,398 open, the difference being the 20 shown); receipts checked on a Greenhouse internship and a Scholarships.com row. **Open:** (a) migration `0035_feed_visits` (two nullable timestamps on `profiles`) is written and journalled but **not applied**, so the "new since you last looked" banner is inert; the code treats the missing column as "no previous visit" (the `funding-goal.ts` pattern). Apply by hand per the migration-records entry below, then declare both columns in `db/schema.ts`. _**Applied 2026-11-17** by hand in one transaction (both statements are `IF NOT EXISTS`) and recorded in `drizzle.__drizzle_migrations` as id 35 with its journal timestamp `…0009` and the file sha256; 17 profiles untouched. The columns are still read through raw SQL in `feed-visits.ts`, deliberately not yet declared in `db/schema.ts`: 0035 has no drizzle snapshot, so declaring them would make the next `db:generate` emit a duplicate ADD COLUMN._ (b) Not built from the plan: the "Just found" lane, the Free weekly-digest "Pro would have told you on the day" line, the pricing page restating the exact count a student clicked from, and the `N of M` tooltip copy. (c) Never seen in a browser signed in: the fit teaser (needs a ready profile), the since-visit banner, the tracker line. (d) Two timestamps instead of the one the owner approved: one column would erase the banner on the first filter change, since every filter re-renders the feed. _**Deployed 2026-11-17** as `0b198af` (the Smart Resume release plus `3514da0` and the `/live` cadence fix) from a clean worktree after `npm run check` passed (1,357 tests). Verified on instela.org signed out: `/live` answers 200 with the corrected schedules (Workday "daily; most boards rate-limited", 7 sources "manual"), the hidden-matches block renders on `/explore` (641 closing within 14 days, 114 found in 24h), and `/pricing` still lists Smart Resume. Items (b) and (c) above are unchanged._

- [x] **`/live` publishes the source catalogue's cadence line, and Workday's is wrong (2026-11-12).** _Fixed 2026-11-17 before the first deploy of `/live`, from a fresh read of `organizations.poll_interval_sec`: Workday now reads "daily; most boards rate-limited" (see the new entry below; the 6-hour figure here was also out of date), and Oracle, Taleo, Rippling, Jobvite, Recruitee, JazzHR and CF Broward read "manual", because the cron has no adapter for any of them._ `SOURCE_CATALOGUE` labels Workday "manual; scheduling deferred", but the Workday entry below measured 346 boards on the 20-minute cron (6-hour re-read). That line was admin-only; it is now public on `/live`. Correct the catalogue's `cadence` for Workday (and re-check JazzHR, Rippling, Jobvite, Taleo) against `organizations.poll_interval_sec`.

- [~] **Feed and Scout stopped returning opportunities once the corpus grew to ~25.7k rows (2026-11-09).** `getFeed` fetches and scores every matched row per request; after the Workday/Oracle imports that is ~23.7k internships and a signed-out `/explore` took 18-28s locally (fetch ~4s, scoring ~14s), long enough to time out on Vercel for Free and Pro alike. `runScout` (`app/scout/actions.ts`) catches every error and shows "could not reach the opportunity index", which hides a timeout as a connection problem. _Fixed the two hot spots found by CPU profile: `relativeDayLabel` built a new `Intl` formatter per call (~3s), and `requirements.ts` ran `rubricSchema.safeParse(undefined)` per row, building a ZodError each time (~2.5s). Warm feed is now ~4s. **Still open:** ranking is still O(corpus) per request, so it will degrade again as sources are added; the remaining ~4s is the wide row fetch plus scoring. Next step is an in-process memo of the scored corpus or moving the ranking into SQL (see the feed comment). Also stop `runScout` swallowing the error type, and give the feed route a `maxDuration`. Not verified on Vercel or signed in._ _**2026-11-10:** the memo landed. Re-profiled first: of a 9-10s bare request, ~7s was waiting for the database to send 25.9k rows and ~3s was scoring. `getFeed` now serves the browse shape (visibility rule plus kind, remote, marketing) from a 3-minute per-instance memo of the unscored open corpus (`getOpenCorpusRows`), and the viewer-independent half of each row (eligibility parse, term view, field taxonomy, requirement facts) is computed once per row object (`deriveRow`). Search, term, deadline, amount, location, merit, college, newSince and show-closed keep the SQL path. Verified on the live corpus that six filter combinations return exactly the SQL row set (`feed-corpus.test.ts` pins the rule and the NULL handling). Measured warm, local: bare feed 9.5s → 1.8s, scholarships 7s → 0.3-0.4s, remote 7.6s → 35-200ms; a cold instance still pays one full fetch. A Drizzle builder is a lazy thenable that re-runs on every `await`, so the first cut cached nothing; `fetchOpenCorpusRows` is `async` for that reason. Hiding a listing calls `invalidateFeedCorpus`, but only on the instance that served the action: other warm instances show a hidden row for up to 3 more minutes. Remaining items unchanged: `runScout` still swallows the error, there is no `maxDuration`, and scoring is still O(corpus) at ~1.8s._ _**2026-11-10 (Scout rebuild, below):** `runScout` now logs the real cause through `describeError` and returns a typed `errorKind`, and `/scout` sets `maxDuration = 60` (which covers its Server Actions, per the Next docs). Still open: the feed route itself has no `maxDuration`, and scoring is O(corpus)._

- [~] **Scout came back empty or off-topic; rebuilt as tiered results that never empty on soft preferences (2026-11-10).** Reported as "no opportunities came up" for "cyber security, with grad of 2028". Measured on instela.org signed out: **production runs the Scout from before `ccc0a51`**, which sent the interest box in as `q` (every word ANDed) and the location as a hard SQL filter: 35 matches, **0 scholarships**, 17.7s. Deploys are CLI-only, so `ccc0a51` (field as a ranking hint only) never shipped, and it overcorrected anyway: the shared taxonomy files cybersecurity under `software`, so its top result was "Entry Level Java Developer". _Built: `lib/scout/results.ts` partitions one ranked `getFeed` pass into **best** (catalogue terms in title, sponsor, eligibility or skills, plus every soft preference), **related** (taxonomy field), **relaxed** (on topic, with the unmet preference named), and **broader**. Soft: interest, location, deadline window, minimum award, typed "remote". Hard: kind, remote-only, the new "only this area", merit, college, blocking requirements; when those empty a Scout, the page names them and offers one-click loosening. `lib/scout/interests.ts` is a 64-entry grouped catalogue (the dropdown); related fields are derived through `fieldsFromText`, never restated. `lib/scout/query.ts` lifts the grad year, state and "remote" out of typed text. A listing that states no location (nearly every scholarship) counts as unknown, not a miss. Also fixed the mobile result row, which never wrapped and gave titles ~60px. `npm run scout:quality` holds 20 cases written before the build: 0 soft-only Scouts return nothing; cyber now leads with CACI/LLNL cyber internships and the ESET, Last Mile and RTF scholarships; ~1.3s warm. Verified in a browser at 1440 and 390px signed out, including the merit+unknown-college empty state and its "Any college" recovery._ **Deployed 2026-11-10** as merge `602f1c5` (this branch plus `master`'s #5/#6 and Workday search) from a clean worktree; `npm run check` passed on the merged tree first. Verified on instela.org signed out: the same "cyber security, with grad of 2028" search now shows 20 results, 257 exact matches, 15 cyber internships and the ESET, Last Mile and RTF scholarships. _That deploy briefly lost the centered setup layout (no source map, larger controls), because it had only ever existed in the Nov 6 production deployment and was never committed. Restored the same day from that deployment's own HTML and stylesheet (`vercel curl`), as a labeled block at the end of `scout.css`; the map still shows while a Scout runs. A deploy can only ship what the repo holds, so anything live must be committed._ **Open:** never driven signed in (stored profile merge, Scout history with the new fields). Not done from the plan: a season/term dropdown (grad year already feeds the term score). Tier 1 cannot see `descriptionText`, which the corpus memo excludes, so a listing that names the interest only in its description sits in "related" or "broader". The related tier is only as good as the taxonomy: for cybersecurity it is software/data, so it mixes in AI and general-tech scholarships.

- [ ] **The Explore Scout start screen says "Free shows up to 10 matches"; free actually shows 20 (2026-11-10).** Seen on instela.org/explore (`ExploreScoutEntry`, "You get a short list" step). `FREE_RANKED_RESULTS` is 20 and the Scout's own upgrade note now reads the real count. Read the constant instead of hard-coding a number. Not fixed: noticed while restoring the portal Scout entry, which was a different request.

- [~] **OSAC (Oregon's state scholarship catalogue): the ranking fix is built; the rows stay hidden until it is deployed (2026-11-10).** _Owner chose option 3 (cap one source's share **and** hide state-limited awards from other states). Built: (1) `capPerSource`/`sourceCapFor` in `feed-trim.ts`: when browsing (no typed search), each sponsor or employer keeps its first max(3, 15% of the window) rows in place and the rest move to the end, never dropped. It covers the whole list, not just the window, because the per-kind reservation that runs afterwards promoted overflow from just below the window (measured: 5 OSAC rows in a capped mixed top 20 before the change). It applies to every source, so large employers (CVS, Wavestone) are capped too. (2) `statedResidency` in `osac.ts` reads only unambiguous typed lines: `Residence (state)` listing state names only, and `Residence (county)` (Oregon counties; "Washington County" is one). It skips "Oregon residency not required" (28 rows), "Preference: Oregon", "for at least 16 years" and any line naming another state's county. 130 of 602 awards carry it, stored as `postings.eligibility.residency` and scored as a residency rule. Measured with the rows briefly visible: OSAC holds exactly 3 of the top 20 for signed-out, Texas-CS and Oregon-nursing profiles, on both the scholarship and mixed feeds; a Texas student with ineligible rows hidden sees 472 of 602. **Still open:** (a) deploy this branch, then unhide with `update postings set hidden_at = null, hidden_reason = null where sponsor_name = 'Oregon Office of Student Access and Completion (OSAC)'`; (b) the other 472 awards are limited by high school, city or college rather than stated residency, so they stay unknown and only the cap holds them back; (c) residency is a per-search input (Scout asks for it), not a saved profile field, so the browse feed cannot hide state-limited awards for a signed-in student who has not stated a state in Scout (see the scoring v2 entries)._ Original entry: **OSAC (Oregon's state scholarship catalogue) is imported and hidden, pending a ranking decision (2026-11-10).** `lib/scholarships/osac.ts` reads all 602 awards from `osacapps.hecc.oregon.gov` (robots.txt allows everything; 13 ASP.NET postback pages), each with typed requirements, and 52 state their essays with length limits, the first source to state essay counts at all (§4). The one deadline on the application page ("March 1*: Final deadline for all materials") applies to every award, and the catalogue heading gives the year, so all carry 2027-03-01. No amounts are stated. Imported, then measured: **OSAC took 14 of the top 20 scholarships for every profile tried**, including a Texas CS student, and 9-10 of a mixed top 20. Nearly all are Oregon-only (338 name specific Oregon high schools; 100 state `Residence (state)`, 74 a county), but v2 requirements only parse "must be a resident of X", and a signed-out visitor has no residency to fail anyway. Known deadlines plus unknown-dropped eligibility let a large catalogue of local awards outrank national ones. All 602 rows were hidden in the same hour with a stated `hidden_reason`; no student had saved one, and neither persist path touches `hidden_at`, so a re-run keeps them hidden. OSAC is out of the weekly cron's default list (`MANUAL_SOURCES` in `scripts/ingest-scholarships.ts`). **Decision needed:** cap any one source's share of a ranked window (the per-kind reservation is the precedent), treat a state agency's catalogue as local and show it only to a matching residency, or both. Parsing `Residence (state)`/`(county)` into a residency rule is worth doing either way. To unhide: `update postings set hidden_at = null, hidden_reason = null where sponsor_name = 'Oregon Office of Student Access and Completion (OSAC)'`. Also new: `ScholarshipListing.identityKey`, because the job-title normaliser merged distinct awards ("Harold Alfred Wyatt #3" and "Harold Alfred Wyatt"; "Class of 1949" and "Class of 1955") and the insert failed on a duplicate key.

- [x] **JazzHR connected, manual-only (2026-11-10).** Measured which platforms the Simplify Summer 2027 list points at that nothing reads: iCIMS 165 companies (56 active), JazzHR `applytojob.com` 75 (24), BambooHR 21, Paylocity 21, Jibe 16. JazzHR's public boards are server-rendered and robots.txt disallows only `/cb` (checked on every read). `sources/jazzhr.ts` classifies the board list on titles and opens only matching job pages (cap 40 per board) for the description and the employer's own "Type" field. `inferAts` deliberately does not map the host, so Tier B cannot enroll JazzHR boards into a Tier A poll with no adapter (pinned by test). `npm run sources:connect:jazzhr` imported **100 internships from 66 of 67 boards**; a repeat run added 0 and refreshed 100. Two boards were switched off by the employer ("JazzHR - Inactive Career Page") and are read as empty; luzco redirects to jazzhr.com and is refused as drift.

- [ ] **803 of ~819 scheduled Workday boards are backed off to daily, nearly all on HTTP 429 (2026-11-17).** Measured on `organizations` while fixing the `/live` cadence: Workday boards on the cron sit at `poll_interval_sec = 86400`, the backoff ceiling, with `last_poll_ok = false` and an average of 3.2 consecutive failures; the sampled errors are almost all `HTTP 429` (Volaris, TAMUS, JCI, Rakuten, S&P, RELX, Salesforce, Boeing…), plus some `404`s on the cxs API. Listings still refresh (newest Workday `last_seen_at` was today), so the read is slow, not dead. Likely cause: the 6-hour Workday cadence plus up to 14 search pages and 40 detail requests per board, run in parallel across ~800 boards on the shared Workday hosts. Needs per-host throttling or a smaller per-run Workday share, not a longer backoff. **Separately:** 68 Oracle, 59 Rippling, 13 Jobvite and 4 Taleo boards sit on the cron and fail every poll with `no adapter for atsType=…`, because tier A only reads the five API families. They should be parked at the manual interval like the rest of their families, so they stop counting as errors in every run.

- [ ] **iCIMS is the largest platform still unread: 165 Summer 2027 companies, 56 active (2026-11-10).** robots.txt is set per employer: `careers-sig.icims.com` disallows `/`, `careers-cotiviti.icims.com` permits job pages. A connector would need a robots check per employer and HTML parsing. Paylocity (21) and Jibe (16) are next; BambooHR (21) stays blocked on its terms (see the 2026-11-04 holds entry).

- [ ] **Company discovery is exhausted on the Summer lists; New-Grad is the new seed (2026-11-10).** Every pollable Summer 2027 board was already enrolled. The Summer 2026/2025 URLs redirect to the same 17,593 records. vanshb03's MIT-licensed list uses `go.vansh.nyc` shortlinks on all 3,435 rows, so it reveals no platform. AcademicWorks, a common scholarship host, now redirects every tenant (robots.txt included) to a Blackbaud migration page. `connect-employer-sources.ts` and `connect-jazzhr.ts` take `--list new-grad` (Simplify's New-Grad list, company names and apply hosts only, the Tier B rule) and skip already-enrolled boards. Imported 2026-11-10, all at manual cadence: Lever 116, Greenhouse 204, Ashby 63, SmartRecruiters 348, Workable 88 (121 seen; the rest deduplicated onto existing rows), and JazzHR 85 more from 118 boards. Visible open internships went 23,957 → 25,037. Largest single employers: Wavestone (108) and Sopra Steria (61), French consultancies with mostly European internships. About 45 boards answered 404 (renamed or removed). Boards whose roles were all full-time were still enrolled at manual cadence, as the earlier connections were; they are never polled. A scheduled cadence for any of this is still deferred.

- [~] **Workday's search missed every internship on big boards; patched on a branch, not yet imported (2026-11-06).** The adapter paged the single query "intern" and stopped at the first page with no internship. "Intern" matches "internal" and "international" and is sorted newest-first, so on a large board page one holds none. Measured read-only on 2026-11-06: **J&J (1,208 matches) and Northrop Grumman (1,646) both returned 0 rows**. `WORKDAY_QUERIES` now runs "internship" (the primary read, with the caller's page budget), then short "interns" and "co-op" top-ups (2 pages each; hitting that cap is not a failure, a fuzzy search over a big board always has more pages). Same two boards after: **54 and 26 rows**, `successfulComplete` true. Recall is still a sample: on J&J the three queries found 62 of the 69 title-evident early-career roles, and reading the other 7 means reading the whole board (~91 requests). Rejected rows count once, repeated-page detection is per query, and any failure ends the whole read. **Re-import done 2026-11-06:** the 367 parked boards were re-read with the new search (dry-run count first: 8,099 listings found, 6,604 already held, 1,495 new as an upper bound) and imported through `connect-workday.ts --apply`, in batches, boards left parked, details off (descriptions still deferred), restricted to boards already in the database by an uncommitted copy of the script that added one filter (the stock script would also have created 52 boards not yet in the database; it also skips boards on the cron). About **1,060 listings were added and about 7,300 refreshed, with 0 closed and 0 miss strikes**; the 346 cron boards picked up roughly 720 more on their own once the fixed adapter reached `master`. Workday open rows went **11,869 to 13,651**, no duplicate canonical hashes. Three boards hit the 10-page cap on the primary search and were skipped on purpose (the script will not import a capped read), then re-read with a higher cap: P&G 188 listings in 16 pages, RTX 144 + 43 (21 + 7 pages) and CVS Health 766 (42 pages), all complete and imported. Still open: 18 parked boards are not in the discovery feed (their links are not in the Simplify list, so the script cannot reach them), and the 2026-11-04 notes saying all enrolled Workday boards are manual-only were wrong: 346 are on the cron. Also unchanged: **a closed Workday job still shows as open to the link checker**, because the public job page answers HTTP 200 for a requisition that does not exist (tested with a made-up id on J&J); the detail API `…/wday/cxs/{tenant}/{site}{externalPath}` does 404, so a close path on that (two consecutive 404s) is the missing piece. **Cadence (added at merge review):** a read is now up to 14 search pages plus up to 40 detail requests on a big board, against the ~1 request per board the cron's 10-minute budget was sized for, so the cron path now re-reads a Workday board every **6 hours** (`WORKDAY_POLL_INTERVAL_SEC`) instead of every 20 minutes. Measured read-only on the live database 2026-11-06: **346 Workday boards are on the normal 20-minute cron** (219 due at that moment, last poll minutes old), 14 are backed off at 9 hours, and 367 are parked with the 10-year manual interval. So the 2026-11-04 notes saying all enrolled boards are manual-only are out of date: discovery enrols Workday boards at the default cadence. Parked boards are unaffected (the manual import scripts call `persistPoll` themselves). Tests: 6 new in `workday.test.ts` and 2 updated; full suite 1,287 pass. The only failure, `extension-invariants` (needs the gitignored `extension/vendor/` build output), fails identically in any fresh worktree and is unrelated.

- [x] **Manual opportunity source connections expanded (2026-11-04).** Per the owner's clarified order, connections come first and scheduling is deferred. Workday, Oracle Recruiting Cloud, Taleo discovered job pages, Rippling, Jobvite and Broward scholarships now link to 11,751 distinct opportunities in the configured database (10,186 Workday; 1,491 Oracle; 14 Taleo; 27 Rippling; 28 Jobvite; 5 Broward). Two Broward programs are explicitly closed; three accept applications. The local USAJobs credentials were verified and student announcements refreshed. Arbeitnow and Remote OK added 211 employer hints in discovery-only, paused sources, never verified feed listings. All 430 enrolled employer boards remain manual-only; no workflow, trigger, production deployment or automatic source activation changed. HP's original page-cap hold was resolved; CVS completed a bounded one-time 235-page read. Full scope, limitations, publisher references and commands are in `docs/source-connections-2026-11-04.md`. Validation: `npm run check` passed with 1,222 tests passing, four skipped, and the two existing lint warnings.

- [x] **Optional detail changes could duplicate an already known source job (2026-11-04).** A metadata-only Mizuho read lost a description-derived term, changed the canonical hash and created one orphan duplicate. Search imports now resolve stable employer source ids before hashing mutable facts; missing location/remote detail cannot erase known facts. Repeated Workday, Oracle, Taleo, Rippling and Jobvite imports verified zero new rows in their exercised scopes. The one probe-created duplicate was removed only after checking user/application references; its original remains and a recovery copy is at `.local/source-connections/duplicate-recovery.json`.

- [x] **Seven failing Workday boards and Rippling's migrated careers page recovered (2026-11-04).** Castleton and Sallie Mae need the underscore tenant names published in their public page configuration; stable source ids retain the hostname identity. Charter, Zurn Elkay, Wawa, Huntington and Signet return 500 without an explicit language header and succeed with `Accept-Language: en-US`. Rippling's own careers page moved to a public Algolia index; the connector reads its published browser configuration, merges location hits and enriches from the existing public ATS detail URLs. All eight passed dry runs and imported 97 distinct listings (92 Workday, five Rippling); repeat imports added zero rows, with no closures or missing strikes. The source-family total is 11,848 linked opportunities and all 438 enrolled employer boards remain manual-only. Regression tests and `npm run check` pass (1,227 passing, four skipped, two existing lint warnings). See `docs/source-connections-2026-11-04.md` for evidence and local report names.

- [ ] **Remaining source access holds after the broad connection pass (2026-11-04).** JPMorgan's Oracle robots endpoint returns 403; Arbeitnow UK's robots review is blocked. The Muse API passed a one-page connection test but needs app registration before use beyond testing. Adzuna and CareerOneStop lack local API credentials. BambooHR, Scholarship America, Seattle Foundation and SVCF need permission under their published restrictions; Remotive's redistribution conditions need resolution. Parse MCP authentication works, but its available tools do not expose the credit balance, so no metered scraper calls were made. The seven Workday failures and Rippling corporate-page migration are now resolved in the entry above. See the source-connection report for exact providers and references. These are access/configuration holds, not scheduling work.

- [ ] **Detail enrichment remains intentionally deferred after connecting sources (2026-11-04).** Bulk Workday imports are metadata-first (47 of 10,186 linked listings currently have descriptions); Taleo supplies source titles/links only, and Jobvite has descriptions on 9 of 28 rows. Unknown pay, deadlines and descriptions stay unknown. A concurrent Workday import also hit a database deadlock and rolled back; its KLA recovery succeeded. Throughput and contention need attention before future automation. This session did not add new scheduling, ranking, eligibility or notification policy.

- [~] **Free/Pro redesign is live; the signed-in half has never been driven (2026-11-03).** Matrix, semantics and rollout are in `docs/free-pro-plans.md`. Commit `d70eba7` was deployed to instela.org from a clean worktree after migration `0032_recurring_allowances` was applied to the live database by hand (see the migration-records entry below for why not `db:migrate`); the backfill wrote 2 grants, both on the one Pro account. Verified live, signed out: pricing, Free list at 20 rows including `?show=500`, Funding Plan API `cap: 20`. The branch was pushed; **`master` was not**, so the scheduled digest/alert jobs still run the old code (Pro-only digest and alerts). Merging to `master` turns on the weekly digest for Free profiles (all 10 have it enabled) wherever the workflow has a Resend key. **Never driven signed in:** resume critique replay, GitHub reserve/release on a failed fetch, LinkedIn/essay session start, cover-letter allowance and hourly throttle, tracker capacity at 10 with reactivation, the Free alert pick, and the digest for a Free profile. Verified in a browser signed out only (pricing at 1440/390px, Free list at 20 rows including `?show=500` and a second filter set, Funding Plan API `cap: 20`, essay/LinkedIn sign-in prompts, landing copy); everything else is unit-tested (allowance policy with a controlled clock, tracker capacity, alert slot and cadence, quote reconciliation).

- [x] **The local Stripe test price is $20.00/month; the page says $5.99 (2026-11-03).** _Resolved the same day by the owner moving Pro to $20/month: the page and the local test price now agree, so local checkout opens. The text below is what it was._ Read-only check against Stripe test mode: `STRIPE_PRICE_APPLY_MONTHLY` = 2000 USD monthly. `getCheckoutQuote` now refuses checkout on any mismatch, so local checkout shows "not available". `STRIPE_PRICE_INSTELLA_PRO_MONTHLY` appears twice in `.env` and names a price that does not exist; no code reads it. No coupons exist, so no student price is offered. To close: point the env var at a $5.99 monthly USD price (and optionally create a `forever` 50% coupon as `STRIPE_COUPON_STUDENT`), then run one test-mode checkout per path. **Confirm the half-cent rounding** of 50% of $5.99 ($2.99 computed) on that checkout before showing it. Production Stripe/Vercel values were not inspected.

- [ ] **The live database's migration records do not match the journal, so `npm run db:migrate` is unsafe (2026-11-03).** `drizzle.__drizzle_migrations` holds 31 rows whose newest `created_at` is `1795809600001`, while the journal stamps 0027–0031 as `…0001`–`…0005`. The objects from 0028–0031 exist (merit aid, `profiles.funding_goal`, student discount claims, Stripe columns), but drizzle applies every journal entry newer than the newest record, so a plain `db:migrate` would try to re-run 0028–0031. 0032 was therefore applied by hand in one transaction and recorded with its journal timestamp (`…0006`) and file hash, which also moves the watermark past 0028–0031. Before the next migration, compare records to the journal and confirm each step is a no-op or real.

- [ ] **Production has no `STRIPE_PRICE_APPLY_MONTHLY` (2026-11-03).** Vercel production carries `STRIPE_PRICE_ID` (172 days old), which no code reads, and `MARKET_READY_BILLING` is set. The checkout code reads `STRIPE_PRICE_APPLY_MONTHLY`, so live checkout has never been able to open a session; with this release `getCheckoutQuote` reports it unconfigured and the pricing page shows "checkout not available yet" instead of a button that fails. To open checkout: set `STRIPE_PRICE_APPLY_MONTHLY` in Vercel to a live $5.99 monthly USD price and redeploy. Values were not read.

- [ ] **Free-plan analytics can count limit exposures but not attribute them (2026-11-03).** `upgrade_prompt_viewed {feature}` and `checkout_started {student}` are counts with no user id, keeping `/privacy`'s promise. Paid conversion after a specific limit is therefore measurable only for the five allowance tools (their grants carry user ids), not for the tracker, saved searches or feed depth. Day-7 return can only be a lower bound from user-owned writes; sign-in alone is invisible. `tool_request_log` has no retention job yet (it only needs an hour). Definitions in `docs/free-pro-plans.md` §9.

- [~] **Scout handoff production-build validation needs the existing billing environment (2026-11-03).** _The likely cause is fixed: `lib/stripe.ts` constructed the Stripe client at import and threw without `STRIPE_SECRET_KEY`, so page-data collection for `/api/stripe/checkout` failed. The client is now created on first use (`getStripe()`), behind the billing flag. A full `next build` was not rerun in this session (a dev server held the build directory), so the build itself is still unverified._ The isolated committed snapshot compiled and passed TypeScript with `next build --webpack`, then page-data collection failed in the pre-existing `/api/stripe/checkout` route because `STRIPE_SECRET_KEY` is unset on this computer. Verify billing environment on the receiving/deployment computer and rerun the full build. No credentials were added, billing behavior was unchanged, and nothing was deployed.

- [x] **Scout follow-up: stale checks looked current and category grouping discarded results after twelve (2026-11-03).** Freshness now distinguishes recent, older, and unverified source observations, with separate first-discovery labels. All admitted feed results survive categorization; the loading receipt counts only displayed items. The preview adapts its source examples to the selected field, and students can open completed results before the animation ends. Focused freshness/retention tests and desktop/mobile browser checks cover this pass.

- [x] **Scout button hover hid the native pointer (2026-11-03).** The shared magnetic cursor no longer hides the native pointer, and resets its outline when a hovered button unmounts. Verified hover on the Scout controls in Chromium. The redesigned Scout uses a neutral twenty-source preview with gray/pulsing/connected pipeline states, an orange center, four centered result filters, and real result/source-observation summaries.

- [ ] **Scout first release uses the existing index; persistent research and account memory remain (2026-11-03).** `/scout` now supports guided preferences, an 11-second source-map visualization, real categorized feed results, and browser bookmarks. `/memory` supports creating, editing, copying and deleting answers on the current browser. Scout preferences and answers are browser-local, not account-synced. Source discovery beyond the current ingestion adapters, scheduled saved Scouts, answer-to-prompt adaptation, and feeding memory into extension autofill remain follow-up work. Prep actions use the existing apply packet; no production migrations or deployments were run.

- [ ] **Merit aid Stage 1 is unverified and unapplied (2026-10-31).** Seven draft schools / 57 sourced alternatives exist; no owner verification, production import, or migration was run. USU, UVU and Utah Tech are held out under their inspected reuse terms. Other drafts retain unresolved source-year, eligibility, renewal, permitted-use and partial-coverage issues; see `data/merit-aid/RESEARCH.md`. All COA values remain unknown. The staging connection did not complete during this stage, so live migration/import integration remains to be rehearsed before release. Stage 2/API and Stage 3/UI/auth/analytics are awaiting their separate approvals; the existing modal lacks typed-code/E4 support and a production-safe per-IP limiter is still needed. No workflow was changed.

- [ ] **Landing student outcome story needs an approved source (2026-10-29).** The landing expansion includes live listing previews, a first-minute walkthrough, free-plan limits, source coverage, and FAQs. No attributed student quote or permission to publish an outcome story was supplied; collect both before adding testimonials or outcome claims. No placeholder testimonial is shown to visitors.
- [ ] **Terms of service has no contact address or governing law (2026-11-02).** `/terms` was written for the Google Cloud console's verification and states only what the product does. It names no contact email (the privacy page has none either, and the crawler string dropped the personal address on purpose) and no governing law or dispute venue, because both are the owner's call. Google's verification usually wants a support contact; add one to both pages. The terms and the new Google section on `/privacy` should also get a lawyer's read before real students rely on them.
- [ ] **`/terms` and the Google section of `/privacy` are not deployed until the next release (2026-11-02).** `https://instela.org/terms` answered 404 when checked. Deploying from this working tree would also ship the uncommitted Google sign-in work (button stays hidden while `GOOGLE_SIGNIN_ENABLED` is unset).
- [ ] **Source registry is empty in the connected local database (2026-10-29).** Read-only inspection found zero `sources` rows and 11,132 unmapped observations. The landing source panel reports actual legacy employer poll history and distinct scholarship adapters when there is no active registry, with labels distinguishing these measurements. Rehearse and apply the existing registry backfill separately before claiming active registered coverage; the landing task makes no database changes.

- [ ] **Scoring v2 supplemental academic context is per search (2026-10-27).** GPA scale, enrollment status, education level, and residence are validated search inputs, not persisted profile columns. Background digests and saved searches only score from available saved context. Persist these fields and their verification state if cross-session academic matching is expanded.
- [ ] **Scoring v2 requirement coverage is deliberately conservative (2026-10-27).** It parses existing eligibility passages at read time; unsupported clauses remain unknown/manual review. Published merit rubrics can be validated when supplied, but this build does not populate an institution rubric catalog or backfill structured source criteria. Expand ingestion and rubric coverage before promising comprehensive academic eligibility matching.

Everything known to be broken, missing, or waiting on a decision. Kept separate
from `scholarship-platform-roadmap.md`: the roadmap is *what to build*, this is
*what is wrong with what exists* plus what is blocked on someone.

**Update rule:** anything discovered mid-build that we deliberately did not stop
for goes here in the same commit. Say so at the end of the session that adds it
— name what you added, and say "no new entries" explicitly when there are none,
so silence is never ambiguous. Fixing an item means editing its line to `[x]`
in the commit that fixes it, leaving the text that describes what it was.

**This file, not the roadmap, is where the remaining work is.** 49 of the
roadmap's 64 lines are done and almost every one still open is blocked on the
owner or needs real students. See `HANDOFF.md` for the ordered list of what to
pick up first.

**Status legend:** `[ ]` open · `[x]` fixed · `[~]` partly done.

---

## 1. Blocked on you — nothing to build until these land

- [~] **Google sign-in is deployed and on, but no one has completed a real Google sign-in (2026-11-02).** _Live on instela.org (commit `85caaa0` on branch `deploy/google-signin`, deployed from a clean worktree): the button renders and reaches Google's account chooser with the right redirect URI. **Open:** finish a real sign-in and confirm the profile row is created; Google branding verification for instela.org (Search Console DNS record) so students do not see an "unverified app" warning. The Vercel value was first saved as `True` and the flag only accepts lowercase `true` — corrected._ Original entry:
  Measured: `GET <supabase>/auth/v1/settings` reports `external.google: false`, so
  the button is hidden unless `GOOGLE_SIGNIN_ENABLED=true` (`lib/auth-providers.ts`)
  — otherwise students would land on a Supabase 400. Verified locally with the
  flag on: the button reaches `/auth/v1/authorize?provider=google` with a PKCE
  challenge and the right `redirect_to`, and a cancelled sign-in
  (`/auth/confirm?error=access_denied`) shows "sign-in was cancelled". **Never
  completed with a real Google account.** To turn on: (1) Google Cloud Console →
  OAuth client (Web), authorised redirect URI
  `https://tumajkbrzxdikgdvdgaz.supabase.co/auth/v1/callback`; (2) Supabase →
  Authentication → Providers → Google, paste client id + secret; (3) Supabase →
  URL Configuration, allow `https://instela.org/auth/confirm` (and
  `http://localhost:3100/auth/confirm` to test locally); (4) set
  `GOOGLE_SIGNIN_ENABLED=true` in `.env` and as a Vercel env var, redeploy.
  Also unverified: Supabase links a Google login to an existing magic-link
  account with the same verified email by default — confirm that on a real
  account before relying on it.
- [ ] **Magic-link email may be hitting Supabase's built-in mail rate limit (2026-11-02).**
  The default Supabase mailer allows only a handful of emails per hour for the
  whole project, which would read as "email rate limit exceeded" for students
  at launch — §2's sign-in entry hit exactly that message. Not measured against
  the current project's limits. Fix is a custom SMTP sender (the Resend domain
  already blocked above) in Supabase → Authentication → SMTP; Google sign-in
  sidesteps it for students who use it.

- [ ] **Student university SSO needs institutional connections.** The separate-session
  Supabase SAML flow, signed account-bound callback, trusted current-student affiliation
  check, 90-day verification expiry, and unique email/identity claims are implemented.
  No university provider is configured yet. Needs university approval/metadata,
  Supabase SAML enabled, mapped current-student attributes, and student/alumni/staff
  tests. Setup is in `docs/student-verification.md`. Inbox-code fallback also needs
  `STUDENT_VERIFICATION_FROM_EMAIL` from a verified Instela Resend sender; the only
  verified Resend domain observed belonged to a different project and was not reused.
- [ ] **The configured Anthropic credential returned 401 invalid x-api-key.**
  Confirmed 2026-10-26 with the models endpoint, without logging the credential.
  Resume imports now work independently using document extraction/OCR and conservative
  editable suggestions; optional enrichment falls back safely. Other Anthropic tools
  still need a valid key. No credential was replaced or exposed.
- [ ] **The configured staging database is unreachable.** Its pooler returned
  `ENOTFOUND tenant/user ... not found` on 2026-10-26. Student discount uniqueness,
  enrollment prerequisites, one-time redemption, deletion/reuse prevention and RLS
  were exercised against the available database in a rolled-back transaction.
  Restore staging access before the next full staging rollout.

These are not code problems. Each one is a key, a credit balance, or a decision
only you can make, and the feature on the other side of it is already written.

- [ ] **`ADMIN_EMAILS` is set locally but not in production.** `/admin` fails
  closed, so on Vercel it currently 404s for everyone including you. Add
  `ADMIN_EMAILS=bennettch1213@gmail.com` as a Vercel env var when you deploy.
  It was added to local `.env` this session (gitignored, as it should be).
- [ ] **`GITHUB_TOKEN` is not set.** The GitHub audit works without one, but
  unauthenticated GitHub allows **60 requests/hour per IP** and a hosted deploy
  shares one IP across every visitor. An audit costs up to 9 requests, so the
  whole site gets ~6 audits an hour. Any token fixes it (5,000/hr) and it needs
  **no scopes** — everything we read is public. Add `GITHUB_TOKEN=` to `.env`
  and as a Vercel env var.
- [~] **`RESEND_API_KEY` is set locally; `REMINDER_FROM_EMAIL` is not — so the
  sender is an unverified fallback domain.** Checked 2026-08-21: `.env` carries
  a real `RESEND_API_KEY` (36 chars), which this entry had claimed for weeks was
  absent. That matters most for the **extension's confirmation email**, which is
  the one that is *not* dry-run by default (see below) — it will make a genuine
  Resend API call the moment a student marks an application submitted.
  `REMINDER_FROM_EMAIL` being absent means `fromAddress()` falls back to
  `reminders@instela.org`, almost certainly not a verified sender on the
  account, so the send returns `failed` rather than delivering. Handled, never
  thrown — the tracker stamp still lands — but it is a live outbound call, not a
  simulation. **To close: verify a sender domain in Resend and set
  `REMINDER_FROM_EMAIL` to an address on it.** The three batch jobs below stay
  inert regardless, because they are dry-run until `--send`.
- [ ] **`REMINDER_FROM_EMAIL` + a verified sender domain.** All three email features —
  deadline reminders, saved-search alerts and the **weekly digest** — are built
  and dry-run verified but deliberately inert, and the apply wizard's
  confirmation email now joins them: it is composed and *shown* in the wizard's
  final step (copyable, never sent), and switching it to a real send is part of
  the same decision. Needs the repo secret and a **verified sender domain**.
  Run `npm run reminders`, `npm run alerts` and `npm run digest` first — with
  no `--send` each prints exactly what would go out. Worth knowing: 288 open
  postings carry a future deadline, but ATS internships almost never publish
  one, so reminders stay quiet until students save scholarships. The digest is
  the one that will actually fire — every profile with a usable profile gets
  one the week after it is switched on.

  **The browser extension's confirmation email is now the fourth, and it is the
  one that behaves differently.** `lib/apply/confirmation.ts` genuinely sends
  when a key is present, rather than being dry-run by default like the batch
  jobs — deliberately, because it is a single transactional email to one person
  who pressed a button one second earlier, so a dry-run guard would be
  protecting them from a message they just asked for. With no key it returns
  `not-configured` and the extension says *"email is not switched on yet — your
  application is still recorded"*. It never throws: the tracker stamp is the
  fact that matters and has already happened, so a failed email must not turn a
  successful application into an error. **Today this means students get no
  confirmation email at all** — everything else about the flow works.
- [ ] **`EXTENSION_ORIGINS` is not set.** The extension API (`/api/extension/*`)
  **fails closed** on it, exactly as `/admin` does on `ADMIN_EMAILS`: unset,
  empty or unparseable means no origin is allowed. Chrome assigns an unpacked
  extension its own ID at load time, so this cannot be committed — load the
  extension, copy the ID Chrome shows, and set
  `EXTENSION_ORIGINS=chrome-extension://<id>` in `.env` (and as a Vercel env var
  when deployed). See `extension/README.md`.
- [ ] **Adzuna app id/key.** Phase 01 line is blocked, not merely unstarted —
  there is nothing to build against until one is registered. Free tier.
- [ ] **Parse credit balance.** ScholarshipPortal's ~3,666 rows have **never
  persisted** across three attempts. Both bugs those attempts exposed are
  fixed; what is unproven is the multi-batch path at that scale. Free tier is
  **200 credits/month**, one crawl is ~19. Check the balance *before*
  re-running `npm run ingest:scholarships -- --source scholarshipportal`.
- [x] **Smart Resume structuring logic (Phase 03).** The roadmap line says "the
  logic you provide" and it has not landed. Do not invent a structure for it.
  _Supplied 2026-11-15: the owner chose "ATS-standard layout plus an optional
  tailor-to-one-listing pass", with Free limited to one conversion every 30
  days and no PDF. Built as `lib/resume/smart.ts` + `/resume/smart`; the rules
  are written out at the top of that file and CLAUDE.md now points there._
- [x] **`DATABASE_URL` repo secret — DONE, and the cron is live.**
  _Verified 2026-08-26 against the Actions API: **460 workflow runs**,
  `ingest-fast` succeeding on schedule with the last run 26 minutes before
  checking, `check-links` green too. `ingest:status` agrees from the other
  side — 950 boards polled, **577 rows able to say "confirmed live" within the
  hour**, 35 new internships in 24h. The corpus is now self-maintaining and the
  "every time I log on it's the same listings" report is structurally closed:
  it no longer depends on someone typing the command._

  _**The `npm install` workaround is holding.** All 28 `ingest-fast` failures
  were on 2026-08-23 (21) and 2026-08-24 (7) — the two days the lockfile fix
  was landing. Since then: 25 green on 8/24, 32 on 8/25, 5 on 8/26, **zero
  failures**. Restoring `npm ci` (§7) is still worth doing but is no longer
  urgent._

  _Original entry, kept for the reasoning:_

- [x] **`DATABASE_URL` repo secret — the push half was done, the secret half
  was yours.** `master` was pushed 2026-08-23 (`65b9d72..13049f3`), so all seven
  workflows are now on the default branch, which is where GitHub requires them
  to be for a `schedule` trigger to fire at all. **What remains is one repo
  secret**: `DATABASE_URL`, at
  `github.com/bennettc1213/instela/settings/secrets/actions`, copied from
  local `.env`. Until it is set, `ingest-fast` runs every 20 minutes and fails
  immediately, which is loud but harmless.

  _Deliberately NOT recommended alongside it: **`PARSE_API_KEY`**.
  `ingest-scholarships.yml` runs weekly with no `--source` filter, so a present
  key would automatically spend ~19+ Parse credits every Sunday against a
  200/month budget — the balance-check-first rule above, defeated by a cron.
  Without the key that workflow reports 3/5 sources ok and exits 0, which is
  the intended state. **`RESEND_API_KEY` likewise stays off**; `reminders.yml`
  always takes the `--send` branch on a schedule, and `reminders/email.ts:91`
  throws without a key, so the job will go red daily and mail nothing. That is
  fail-safe as designed but it is also daily noise, and noise on Actions trains
  you to ignore the ingest failures that do matter — worth disabling that one
  workflow until a verified sender exists._

  _Committing was a prerequisite, not bookkeeping: the two-observation fix in
  `lib/ingest/reconcile.ts` was **entirely uncommitted** (0 references to
  `missingStrikes` in the committed file, 10 in the working tree), so enabling
  a 20-minute cron on the old code would have closed a live posting on a single
  absence, 72 times a day, against the live database. Found by auditing before
  pushing rather than after._

  _Measured 2026-08-22 after "every time I log on I'm getting the same
  scholarships and internships, no new ones": the newest ingest run in the
  database was **2026-08-14**, seven days earlier. `new_24h` was 0,
  `confirmed_1h` was 0, `polled_last_hour` was 0. The feed was not repeating
  itself because of the ranking — it was repeating itself because the corpus
  had not changed in a week, and every row claiming "confirmed live" was
  resting on a week-old observation._

  _A manual `npm run ingest:fast` fixed it on the spot: **784 boards polled,
  339 new postings**, internships 1,911 → 2,250, and rows able to say
  "confirmed live" went **0 → 1,918**. `npm run ingest:scholarships` against
  the three free direct scrapes added 8 more and correctly closed 12 (absent
  on the 8/14 scrape and absent again now — the two-observation rule, not a
  single miss). **But this decays again within a day.** Until the secret is
  set and the repo is pushed, the only thing keeping the corpus fresh is
  someone typing the command. The two Parse-metered sources were deliberately
  left alone — the balance has to be checked first, per the entry above._
- [ ] **`ingest-daily` fails every single run, on one step: `ingest usajobs`.**
  Found 2026-08-26 by reading the Actions API rather than `ingest:status` —
  **`ingest:status` cannot show this, because it only records runs that
  succeeded.** Both scheduled runs (8/24, 8/25) are red and the step breakdown
  is unambiguous: `discover companies` **succeeds**, `ingest usajobs`
  **fails**, everything after is skipped.

  _Cause is almost certainly two missing repo secrets rather than a code bug.
  `ingest-daily.yml:85-86` passes `USAJOBS_API_KEY` and `USAJOBS_USER_AGENT`
  from `secrets.*`; `DATABASE_URL` is set (which is why the discovery step
  beside it works and why `ingest-fast` is green), but these two are not. Both
  **exist in local `.env`** — 44 chars and 23 chars — so this is a copy, not a
  registration. Add them at
  `github.com/<repo>/settings/secrets/actions`._

  _**What it costs while broken:** USAJobs is 21 federal student postings and
  the only source in the corpus where **100% carry a real employer-stated
  deadline**, which is exactly the data the Phase 05 deadline reminders need
  and which ATS internships almost never publish. Company discovery is
  unaffected — that step passes._

- [x] **`ingest-fast` is scheduled every 20 minutes and actually runs every
  3-5 hours.** _Closed 2026-11-03: observed **75 finished tier A runs in 24
  hours** (target 72; the GitHub cron backup adds a few, and the concurrency
  group queues them), starting on the :02/:22/:42 marks the n8n trigger fires
  on. `/admin/sources` now shows this count live. 2026-11-01: moved the trigger off GitHub's scheduler. n8n
  workflow "Instela - Ingest Trigger (every 20 min)" (id `GVzfCnr6kVr254tU`, on
  benchu33.app.n8n.cloud) POSTs `workflow_dispatch` to `ingest-fast.yml`; the
  first test fired run #833 one second after the call. "Instela - Ingest
  Watchdog (hourly)" (id `IRMSt1BLwAmTV14l`) emails if no successful run in 90
  minutes. At the time of the test the last success was 17:20 UTC, ~2h stale,
  so the watchdog's first email was real. Left `[~]` because the cadence has
  not yet been observed over a day: check `ingest_runs` gaps tomorrow. The
  `*/20` cron in `ingest-fast.yml` is left in place as a backup; the workflow's
  `concurrency` group stops the two from overlapping. **New dependency:** the
  GitHub token behind both workflows (fine-grained, Actions read/write on this
  repo) **expires 2026-12-31**. When it does the trigger fails silently and only
  the watchdog notices, so renew it before then. Both workflows hard-code the
  repo name `arc-explore`; renaming the repo (§7) means editing two URLs._ Measured 2026-09-03 off `ingest_runs`, which is the only place
  this is visible — `ingest:status` reports the last run's age but not the
  gaps between runs, so a cron that fires a sixth as often as it claims looks
  identical to a healthy one until you list the timestamps:

  ```
  16:40   12:35   07:47   02:55   23:51   21:53   19:17   (UTC)
  ```

  _Not our code — `ingest-fast.yml` carries `cron: "*/20 * * * *"` and its
  own comment already notes GitHub queues scheduled runs on a best-effort
  basis. High-frequency crons are the first thing GitHub's scheduler drops
  under load, and there is no setting that changes it. **The real options are
  to accept it, or to move the trigger off Actions** — Vercel cron was already
  ruled out in that file's header (functions cap at 60s/300s and a poll of
  1,200 boards does not fit), so moving it means an external scheduler hitting
  a webhook, which is a new moving part to justify._

  _**What it costs is smaller than it looks, and worth stating precisely so
  nobody over-invests here.** A run adds 0-73 new rows (observed: 0, 0, 2, 7,
  8, 12, 73), so even a perfectly-punctual 20-minute cadence is roughly 100 new
  rows a day against a corpus of 5,164. **Ingestion was never going to make the
  feed feel fresh** — that is why the frozen-feed report was answered in the
  ranking (§2) rather than here. What the drift genuinely costs is the
  "confirmed live" claim: `confirmed_1h` was **0** at the time of measurement,
  so no row could honestly say it had been re-verified within the hour. The UI
  is not lying — `describeTiming` reports the real observed age — but the
  strongest freshness claim the product is built to make is unavailable most of
  the day._

  _**Related and more urgent: `ingest-daily`'s `usajobs` step fails every
  run** (see the entry above it), and that now costs more than it did.
  USAJobs is the only source where **100% of rows carry an employer-stated
  deadline**, and deadlines feed the timing score — which, since the ranking
  change, carries real weight on the free tier rather than acting only as an
  exact-tie breaker. Two missing repo secrets are holding up the best timing
  data in the corpus._

- [x] **Workable is connected as a fifth job-board source (2026-11-03).** Of 689 active intern-hiring companies in discovery whose board we could not read, 411 use Workday, 59 Oracle/Taleo, 38 Workable, 0 Recruitee. Workable shipped first (`sources/workable.ts`, commit `a24b062`, cherry-picked alone onto `origin/master` as `7329d59` so the cron could poll it without taking this branch's unreleased Free/Pro work). Discovery enrolled 83 Workable boards; the next n8n-triggered poll read **83/83 successfully and stored 172 open internships**. **Workday is next and is the larger prize**: its public careers search works and `robots.txt` blocks only `/refreshFacet/`, but boards run to 1,374 jobs at 20 per request, so it must be read by searching "intern" and paging until a page has no internships. A search read cannot prove a job is gone, so Workday rows should never close on absence, only via the link checker.

- [ ] **108 of 1,104 employer boards have failed 5+ consecutive polls**
  (measured 2026-08-26; `ingest:status` reports 155 failing / 151 backed off at
  the ≥1 threshold). Spread across all four ATS families rather than
  concentrated — greenhouse 49, smartrecruiters 23, ashby 22, lever 14 — so it
  is **not one adapter breaking**; the likelier cause is employers deleting or
  renaming boards, which is a normal thing for a board to do. Needs a decision
  rather than a fix: a board that has failed five times running is probably
  gone, and the question is whether its still-open postings should keep
  claiming freshness. Note this interacts with the two-observation doctrine —
  a failing *poll* is `no information`, exactly like a 403 in `linkcheck.ts`,
  so it must not close anything on its own. Retiring the board and marking its
  rows `periodic_check` would be the honest move; closing them would not.

- [x] **Field taxonomy decision — does this serve non-tech students?** `FIELDS`
  has six keys, all tech/business. Of 1,632 unclassifiable scholarship rows,
  **182 name a subject the taxonomy has no key for** — education (42),
  nursing/health (36), engineering (29), arts/media (28), law (19), science
  (18), trades (16) — and 1,450 state no subject anywhere. Adding keys widens
  `INTEREST_OPTIONS`, the profile intake and both Fit Scores. It is a product
  decision about who this is for, not a parser change. _2026-10-26: owner explicitly
  requested broad college/medical coverage. Added 30 non-tech fields, searchable
  multi-selects in onboarding/profile, custom interests, and corresponding explicit
  field-matching patterns. Unknown custom subjects remain unscored rather than guessed._
- [~] **Gamification: the completion meter is built; applying points and
  referrals are not — say if you disagree.** The Phase 06 line says "points for
  profile completion, applying, and referrals". The recommendation here was
  build the completion meter, drop the applying points, defer referrals, and
  that is what shipped. **Points for applying rewards volume**, which this
  project decided against on the record — the auto-submit refusal (Phase 05)
  cites poor mass-apply response rates and employers filtering for exactly that
  behaviour, so paying students in points to do more of it contradicts that in
  the same product. **Referrals need a referral system** that does not exist,
  and building one before there are users to refer is Phase 07 work at the
  earliest. Completion also ships as *coverage* rather than as points, for the
  reason the GitHub audit gives about the contribution graph: a number you can
  raise without your outcomes changing is not worth showing. Reopen this if you
  want either of the other two anyway.
- [ ] **Peer reviews need users, and moderation — needs your call.** Phase 06
  line. With no students on the platform this is a black hole worse than the
  reports queue: reports at least feed a triage list one operator works, while
  peer reviews are public content that needs a moderation path before the first
  one is written. Recommendation: defer to Phase 07, after the beta group
  exists, and decide the moderation rule before building it.
- [ ] **MCP servers need authorization** (environment, not this codebase):
  **claude.ai** and **Thumbtack**. claude.ai connectors go through claude.ai
  connector settings; others through `/mcp` in an interactive session. Nothing
  built so far depends on them.

---

## 2. Known bugs

> **2026-12-10 backend audit.** Four read-only audits (ingestion, database, security, build). The full report, with evidence and a phased fix plan, is kept **outside the repo** on the owner's machine (`Desktop/instela-audit-2026-12-10/REPORT.md`) because it describes exploitable issues that are still unfixed. The entries below are the repo-side record.

- [ ] **Production database is over its plan size and read-only; every write fails (2026-12-10).** 1,558 MB against Supabase Free's 500 MB, and `default_transaction_read_only=on`. Since 2026-12-05 15:44 UTC every `ingest-fast` run has failed on its first insert. That is what the hourly "listing polling has gone stale" emails are. Sign-up, tracker saves, allowances, Stripe plan writes, `reminders` and `check-links` are all failing. Cause: `posting_lifecycle_events` is 1,076 MB, 99% of it per-poll `last_seen` rows written at `lib/ingest/persist.ts:955` that nothing reads. `poll_run_marks` is 271 MB and is never pruned. Fix: stop writing `last_seen` events, add marks retention, then rebuild both tables with keep-and-TRUNCATE (not DELETE) in a write window.
- [ ] **The Nov 18 ingestion "pause" (`26d1457`) never paused anything (2026-12-10).** It removed the `schedule:` triggers, but the n8n trigger uses `workflow_dispatch`, so runs went on about 72 times a day until the database locked. The watchdog has no notion of an intended pause and emails hourly forever. Fix: one `INGEST_PAUSED` variable that the workflow, the trigger and the watchdog all respect, and watchdog alerts only on state changes, with the cause in the subject line.
- [ ] **Ingest re-downloads the whole corpus on every poll (2026-12-10).** `existingRows` (`persist.ts:285-311`) loads closed rows and `description_text` for every board on every run. That is about 5 GB/day of egress against a 5 GB/month Free quota. Stop selecting descriptions and closed rows there.
- [ ] **`check-links` reports success while all of its writes fail (2026-12-10).** It goes green in Actions under the read-only database. It should exit non-zero when writes fail.
- [ ] **A database-grant issue lets a signed-in user change data the app treats as server-owned (2026-12-10).** Details are kept in the private audit report until it is fixed. Fix: remove `public` from Supabase's exposed API schemas, revoke the client write grants, and add a CHECK constraint.
- [ ] **Two open redirects in return-path validation (2026-12-10).** `safeNextPath` (`lib/safe-redirect.ts`) after sign-in, and the profile-save return path. Fix: parse with `new URL()` and require the same origin, as `scoutReturnPath` does. Add tests for the bypass characters.
- [ ] **`/api/essay/critique` makes model calls with no throttle (2026-12-10).** Add `throttleAiRequest`, as the cover-letter actions have, and stop returning raw error messages.
- [ ] **`next@16.3.0` has critical advisories (2026-12-10).** Upgrade to 16.5.1, which supersedes the 16.4.3 note in §7. `zod` and `sharp` also have high advisories.
- [ ] **No security headers in production (2026-12-10).** There is no CSP, no frame protection, no `nosniff` and no Referrer-Policy. Add them in `next.config.ts` without breaking the embedded-apply page.
- [ ] **Signed-out heavy endpoints and the magic-link send have no rate limit (2026-12-10).** Affected: `runScout`, `/api/explore/scholarships`, `/github?u=`, the sign-in email, and resume upload (which also has no magic-byte check and no OCR size or time cap).
- [ ] **Migration bookkeeping has drifted so far that `db:migrate` is a no-op (2026-12-10).** `0028_merit_aid` will never apply, though its tables are declared and queried. 5 hash mismatches, 2 records with no file, 0030/0031 unrecorded, snapshots stop at 0025. This supersedes the 2026-11-03 migration-records entry above.
- [ ] **1,290 open, visible listings are past their deadline, and 60% of open listings are unseen for over 30 days (2026-12-10).** Mostly Workday, including 11,465 rows from parked boards read once in November. This widens the 2026-11-17 Scholarships.com entry above. A feed staleness rule is needed.
- [ ] **Workday 429 pile-up at 00:02 UTC; 153 no-adapter boards still on the cron (2026-12-10).** It is now 802 of 822 Workday boards backed off. This updates the 2026-11-17 entry above with current numbers.
- [ ] **The n8n GitHub token expires 2026-12-31 (2026-12-10).** Renew or retire it before re-enabling ingestion.
- [ ] **Autopush committed local artifacts (2026-12-10).** About 45 MB of `output/` trailer media, a dev-server log, local agent config, and the path `11/2/2026.MD/.MD/.md`. Untrack them and tighten the autopush include list.
- [ ] **No error tracking, and most Server Actions swallow errors (2026-12-10).** There are 4 `console.error` calls in `src/`. `/explore` still has no `maxDuration`.

- [x] **Every Google and email sign-in landed on the home page signed out (2026-11-03).** The real cause behind the report above. The owner's account had no successful sign-in since 2026-11-02 20:52 UTC (`auth.users.last_sign_in_at`). Measured on production with a throwaway account: asked to return to `https://instela.org/auth/confirm?next=%2Fprofile`, Supabase refused it as not on the redirect allowlist and fell back to the Site URL, `https://instela.org.`, with the session in a `#fragment` nothing reads; the bare `https://instela.org/auth/confirm` was accepted. _Fixed: the return address is now always bare (`authConfirmUrl`, pinned by a test) and the destination travels in a 30-minute `instela_post_auth_next` cookie scoped to `/auth`, read through `safeNextPath` and cleared on use (`lib/post-auth.ts`). Old `?next=` links still work._ **Two Supabase settings are still worth fixing by hand** (Authentication → URL Configuration): the Site URL has a trailing dot (`https://instela.org.`), and adding `https://instela.org/**` to the redirect list would make query strings acceptable again. Not verified end to end with a real Google account: that needs the owner's sign-in.

- [x] **"When I sign in and go back to the homepage it signs me out" (2026-11-03).** The session was never lost; the header was stale. The site shell lives in the root layout, which Next keeps across client navigation, so a header drawn signed out (before the emailed link was opened in another tab, or on a page restored by the back button) kept saying "Sign in" over a page body that was signed in, and hid the admin link. Reproduced on instela.org with a throwaway account: body "Open your tracker", header "Sign in / Get started". _Fixed in `9d78cb3`: `SiteShell` compares its `signedIn` prop with the session cookie (`lib/auth-cookie.ts`) on mount, navigation, focus, visibility and `pageshow`, and calls `router.refresh()` on a mismatch, once per page and cookie state. Re-run on the live deploy: the same sequence now ends on "Your profile / Open workspace". Not tested: real iOS Safari, and the sign-out direction (signing out in another tab), which uses the same check. The same commit adds a "Dev portal" link for admins; seen only as a non-admin so far (absent, as intended)._

- [ ] **`ingest_runs.status` says `successful_complete` for runs that failed and for runs still in progress (2026-11-03).** Found building `/admin/sources`. The column defaults to `successful_complete` at insert, so an unfinished run carries it; and the scholarship and USAJobs scripts never pass a status, so the 2026-11-01 Scholarships.com and ScholarshipPortal runs (`PARSE_API_KEY is not set`, 0 read, 1 error) and the 2026-11-03 USAJobs run (keys missing) are all stored as successes. Only tier A sets `partial`. `/admin/sources` judges health from rows read, errors and `finished_at` instead (`lib/admin/source-health.ts`), so the page is right, but anything else reading `status` is not. Fix: insert with a `running` status and have `finishRun` derive `failed` when a run read nothing and errored.

- [ ] **1,559 Scholarships.com rows are shown as open on an August observation (2026-11-17).** Measured on `postings`/`ingest_runs`: about 80% of visible open scholarships (1,559 of ~1,946) are Scholarships.com rows last seen **2026-08-14**. Every weekly run of `scholarshipscom` and `scholarshipportal` since then read 0 rows with 1 error (`PARSE_API_KEY` is deliberately unset in CI, see §1), and a failed run is correctly treated as no information, so nothing closes them. The result is that the bulk of the scholarship feed rests on a three-month-old sighting while the page calls it open. Options: check the Parse balance and run the source once by hand; or age rows out of the default feed after N weeks without a successful sighting (a staleness rule, not a closure); or label them with the date last confirmed. Healthy as of the 2026-11-15 run: UNL (288 read, 2 new), UNR (59), IUP (24, 7 new). Also seen: 16 open rows past their stated deadline (UNL 7, IUP 9) stay in the browse feed labelled "deadline passed"; they close only through the two-scrape rule.

- [ ] **CFT Texas returned 48 scholarships on 2026-11-01 and none is open.** `/admin/sources` flags it "needs a look". It may be honest, since CFT states each award's open status directly and the season may simply be closed, but 0 of 48 is also what a changed status field would look like. Check the live page before the next Sunday run.

- [x] **Saved scholarships never appear on `/tracker`.** `listApplications`
  (`lib/applications/store.ts`) inner-joins `organizations`, and scholarships
  have no `org_id` — so a student can press "save" on a scholarship, see the
  button turn to "▪ saved", and never find it on the tracker. Found 2026-10-26
  while building the scholarship Plan view's funding meter, which needed the
  same rows and therefore uses its own left-joined query
  (`getFundingTotals` in `lib/scholarships/explore.ts`). Fix is a `leftJoin`
  plus `coalesce(organizations.name, postings.sponsor_name)` for the company,
  the same coalesce `FEED_SELECT` already does. Not touched here: it changes
  the tracker, which this work was told to leave alone.

  _**2026-11-01 — the new portal now disagrees with the tracker because of
  this, measured on live data.** `/portal` (`lib/portal/activity.ts`) reads
  `postings` directly with a left join, so it counts scholarships. For one test
  account holding 3 tracked listings (2 scholarships submitted worth $15,000,
  1 internship saved) the tracker's inner join returns **1 of 3**, the portal
  returns all 3. The portal is right and the tracker is wrong, so the portal was
  not bent to match it — but until this fix lands, "Submitted" on `/portal` and
  on `/tracker` can differ for anyone who has tracked a scholarship. Fixing the
  tracker's join closes both._

  _**Fixed 2026-11-01** (remodel Phase 4): `listApplications` now left-joins
  `organizations` and reads the company as
  `coalesce(organizations.name, postings.sponsor_name, 'sponsor not stated')`,
  the same coalesce `FEED_SELECT` uses. Not driven with a signed-in session —
  same §3 gap as the rest of the tracker._

- [x] **`/pricing` ignores the `?feature=` parameter every upgrade link sends.**
  Found 2026-11-01 building the portal. `UpgradeWall` links to
  `/pricing?feature=<key>` and so do the portal's locked tiles, but
  `app/pricing/page.tsx` reads no `searchParams` at all, so the student who
  clicked "Essay review — Pro" lands on the generic plans page with nothing
  saying why. Nothing is broken — the link works — but the parameter is dead
  weight until the page highlights that feature's row.
  _Fixed 2026-11-01: the page parses `feature` against `FEATURE_KEYS` (unknown
  values are ignored, never echoed), shows a "you came here from" panel with
  the feature's description, per-plan limit and status, and marks its line in
  each plan card. Verified on `?feature=essay_reviewer`._

- [x] **FIXES §5b says free depth was "cut from 20 to 10"; the code says 20.** _Fixed 2026-11-02: the owner confirmed ten, `FREE_DAILY_RESULTS` is now 10 and the one hard-coded "20" in the tiers copy (`feed_full_depth`) now says 10; every other surface reads the constant. The text below describes what it was._
  `FREE_DAILY_RESULTS = 20` (`lib/feed-trim.ts:20`, whose own comment calls
  twenty "the public promise across the homepage, pricing, onboarding, and
  emails"), and `FEATURES.feed_full_depth` also says "daily 20". The entry
  marked `[x]` under "Session 6" describes a change that is not in the tree. The
  portal's "Free shows your top 20 matches" is derived from the constant, so it
  is right against the code — the doc is what is stale. Decide which number is
  real, then correct the entry or the constant.

- [ ] **Two program totals are stored as per-award amounts, and "up to" ranges
  render as a flat figure.** Measured 2026-10-26 over the 349 open
  scholarships with a stated amount: "American Indian Education Foundation
  Scholarship" stores `amount_min = 450000` beside `program_total = 101250000`
  and `awards_count = 225`, and "The Mensa Foundation Scholarship Program"
  stores `175000`; the next largest is $22,000. Separately, 7 ranges have no
  floor (`amount_min` null, e.g. Horatio Alger "up to $22,000"), and
  `formatAward` renders them as "$22,000" in the list. **The Plan view guards
  both** — `PLAUSIBLE_AWARD_MAX = 100_000` treats a larger per-award figure as
  unconfirmed, and a floorless range is shown as "up to $X" and never ranked
  as confirmed (`lib/scholarships/plan.ts`) — but the list and the listing page
  still show them as stated. The real fix is at ingest, where the program total
  should never have reached the per-award column.

- [ ] **Every `notFound()` in a page answers HTTP 200, and that quietly
  defeats `/admin`'s whole access design.** Found 2026-09-03 while verifying
  the tools on production. Measured directly against instela.org:

  | url | HTTP | what it renders |
  |---|---|---|
  | `/nope-not-real` (no such route) | **404** | the not-found page |
  | `/admin` (not an admin) | **200** | the not-found page |
  | `/listing/<valid-uuid-we-do-not-hold>` | **200** | the not-found page |
  | `/listing/not-a-uuid` | **200** | the not-found page |
  | `/compare?ids=<unknown>` | **200** | the not-found page |

  _**No content leaks and that was checked first**, on `/admin`, `/profile`,
  `/resume`, `/tracker` and the apply packet: zero admin markers (reports,
  triage, hidden_reason, resolve, metrics), no email, no GPA. The guard runs
  and the body is right. **Only the status code is wrong.**_

  _**Why it still matters for `/admin` specifically.** `admin/auth.ts` states
  the rationale in its own comment: "`notFound()` rather than a redirect to
  sign-in, deliberately. A login prompt confirms the route exists and is worth
  attacking; a 404 tells someone who is not an admin exactly what a wrong URL
  tells them." That last clause is now false. A wrong URL returns 404 and
  `/admin` returns 200, so **the status code alone distinguishes them** — the
  exact signal the design was built to withhold. It is a weaker leak than a
  login prompt, but it is the same category, and the code that claims otherwise
  is still sitting there._

  _**Cause is almost certainly streaming, not the guard.** `requireAdmin()` is
  the first statement in the page component and `notFound()` throws before
  anything else runs — but the root layout renders `Nav`, which is async
  (session + tier), so the shell has already begun streaming with a 200
  committed by the time the page segment throws. Next can then only swap the
  rendered content, not the status line. That also explains why an unmatched
  route still gets a real 404: it never reaches a layout._

  _**Second cost, unrelated to admin: soft-404s.** A dead `/listing/<id>`
  answering 200 is what search engines penalise, and every listing URL in this
  corpus eventually dies. Not urgent, but it is the same one fix._

  _**Not a regression from this session** — nothing in the ranking or search
  work touches routing, layouts or `notFound`. To close it, the admin check
  wants to move somewhere that can answer before the shell flushes;
  `src/proxy.ts` already runs per-request and already refreshes the Supabase
  session, so it holds the email `isAdminEmail` needs. Deliberately **not**
  attempted here: it is auth-adjacent, it was not what this session was asked
  for, and a wrong edit there fails open._

  _**`redirect()` has the same problem, found 2026-10-26.** Forwarding old
  `/?kind=…` feed links from the new landing page with `redirect()` inside the
  page measured **200 plus a `<meta http-equiv="refresh" content="1;url=…">`**
  — the layout had already committed the status, so Next fell back to a
  client-side bounce with a visible flash of the wrong page. Moved to
  `src/proxy.ts` (`legacyFeedRedirect` in `lib/routes.ts`), which answers
  before rendering, and it is now a real 307. That is the same move this entry
  recommends for `/admin`, and it worked._

- [x] **The feed's own "open now" stat counts rows the feed will not show.**
  `getFeedStats` filters only `closed_at is null`, while `getFeed` also drops
  `hidden_at` and `term_ended_flag_at` rows — so the strip on `/explore` can
  read higher than the feed beneath it. Found 2026-10-26 while building the
  landing page's stats, which use a separate `getLandingStats` applying the
  feed's full visibility rule for exactly this reason. Small, but it is a
  number on the page that disagrees with the page; point `getFeedStats` at the
  same three conditions.
  _Fixed 2026-11-01: `getFeedStats.open` now applies all three conditions._

- [x] **`/api/extension/packet` validates the URL before checking the
  session**, so an unauthenticated request gets `400 {"error":"missing url"}`
  where §5b's enforcement table says 401. Measured on production; the sibling
  `/api/extension/applied` correctly answers `401 {"error":"not signed in"}`.
  Nothing leaks — the 400 is a fixed string that says nothing about any
  posting — but the two endpoints disagree about which check comes first, and
  the audit table records a behaviour the endpoint does not have. Order the
  auth check first, and the table becomes true again.
  _Fixed 2026-11-01; verified locally: a bare unauthenticated GET now answers
  `401 {"error":"not signed in"}`._

- [x] **`lib/tools.ts` tells the nav that all four tools are "open
  signed-out", and two of them are not.** Its header comment reads "Open
  signed-out on purpose, like each tool it names: the github audit runs only on
  public data, and the others run entirely in your browser." Verified on
  production in a clean browser context with no session and no dev cookie:
  `/github` genuinely is open and returned a real audit (53/100 on 5 of 5
  checks, fetched live); **`/linkedin` renders zero textareas and says "sign
  in to use the builder and checker"**, and **`/essay` renders zero textareas
  behind the Apply gate**. The gating is correct and deliberate — the RSC never
  mounts the component, which is exactly what §5b claims — but the tools menu
  promises access it does not grant, which is the discoverability complaint in
  §5 inverted: a student clicks a blurb saying it runs in their browser and
  meets a wall. Either the comment and the two blurbs say what a click actually
  costs, or the tools are opened up. **A one-line-each documentation fix, not a
  code change.**
  _Fixed 2026-11-01 (remodel Phase 1, "distinguish available tools from
  unfinished ones"): each tool now carries `access` ("open to everyone",
  "free account · 1 run", "Pro plan", "Pro plan · beta…") and `status`, shown
  in the tools menu, mobile menu, feed tease and landing toolkit; the extension
  card carries a BETA badge. The paid plan name comes from `TIER_LABELS`, so
  it cannot drift again — the landing FAQ and free-plan copy were still saying
  "Apply", a plan renamed to Pro, and now read the constant too._


- [x] **Sign-in was completely broken in production — "fetch failed" on every
  attempt.** Reported directly ("we can't sign into accounts anymore").
  Reproduced live at `instela.org/login`: every submission returned the raw
  string `fetch failed`, which is `sendMagicLink`'s verbatim passthrough of
  whatever `supabase.auth.signInWithOtp` throws.

  _**Root cause: Vercel's production `NEXT_PUBLIC_SUPABASE_URL` pointed at a
  different, non-existent Supabase project.** Diagnosed by isolating each
  layer before touching anything: (1) called Supabase's `/auth/v1/otp`
  endpoint directly from outside Vercel with the local `.env` anon key — 200
  OK, so the Supabase project, its email-OTP feature, and the redirect-URL
  allowlist were all fine; (2) ran the identical code path against
  `localhost:3100` with local `.env` values — worked immediately ("check your
  email"), which cleared the code itself of any regression; (3) with Supabase
  and the code both cleared, the only remaining variable was Vercel's actual
  production environment, which `vercel env pull` cannot fully reveal for
  secret-typed vars — so a **temporary diagnostic route** was deployed
  (`/api/debug-supabase-env`, never committed — the CLI deploys the working
  tree, not a commit, so it never needed to be) to echo back the two Supabase
  values, which the code's own comment already establishes are public by
  design ("the anon key ships to the browser... RLS is what protects data").
  It showed `NEXT_PUBLIC_SUPABASE_URL=https://pbhcuhifdvrtzkhaairn.supabase.co`
  — a hostname that returns **NXDOMAIN**, not the project in local `.env`
  (`tumajkbrzxdikgdvdgaz`). `DATABASE_URL` was fine and pointed at the correct
  project the whole time (confirmed via its pooler username,
  `postgres.tumajkbrzxdikgdvdgaz`, without ever printing the password) — that
  is why the feed and every DB-backed page kept working normally while sign-in
  alone was dead. All ten Vercel env vars were set exactly once, 110 days ago,
  and never touched since; the working theory is that the Supabase project was
  recreated at some point and whatever synced `DATABASE_URL` picked up the
  change while the three manually-set `NEXT_PUBLIC_SUPABASE_URL` /
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` values did not._

  _**Fixed by overwriting all three with the values already verified working
  in local `.env`, for both Production and Preview.** One real mistake made
  and caught while doing this: batching the `vercel env add` calls in a shell
  loop piped through stdin corrupted the values — `NEXT_PUBLIC_SUPABASE_URL`
  ended up holding the anon key's JWT instead of a URL, and
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` silently failed to save at all, because
  Vercel's CLI refuses a bare `NEXT_PUBLIC_`-prefixed value that "looks like a
  credential" until you pass `--type` explicitly, and the loop's piped stdin
  swallowed that prompt instead of surfacing it. Caught immediately by
  re-listing the vars rather than assuming the loop succeeded, then redone one
  variable at a time with `--value` and an explicit `--type config` (both
  values are meant to be public, per the same design comment above) —
  `--type secret` for `SUPABASE_SERVICE_ROLE_KEY`, which is not. Verified with
  a second `vercel env pull`, which decodes the anon key's JWT payload and
  confirms `"ref":"tumajkbrzxdikgdvdgaz"` — the correct project._

  _**Verified end-to-end after redeploying**, not just by re-reading the env
  vars: `instela.org/login` now returns **"email rate limit exceeded"**
  instead of `fetch failed` — Supabase's genuine rate-limit response, hit
  because the diagnosis itself sent several real OTP requests to the same
  address in a few minutes. A rate limit is a real, correct response from a
  reachable project; `fetch failed` was a DNS lookup failing before any
  request left the building. The temporary debug route was removed and
  confirmed 404 before the final redeploy — nothing from this session's
  diagnosis is left on production._

  _**Left alone, and worth knowing about:** `NEXT_PUBLIC_APP_URL` is a fourth
  stray env var from the same 110-days-ago batch, referenced nowhere in the
  codebase (`grep` confirms zero hits) — the code reads `NEXT_PUBLIC_SITE_URL`,
  which was never set at all. That did not contribute to this bug: unset,
  `getSiteOrigin()` falls back to `VERCEL_PROJECT_PRODUCTION_URL`, which
  already resolves to `instela.org` correctly. Not deleted here since it may
  be leftover Stripe-integration scaffolding and removing env vars was outside
  what this fix needed — worth a cleanup pass if the Stripe vars ever get
  wired up for real._

- [x] **The UNL crawl intermittently drops a row.** Fixed by porting the two-observation
  rule from `lib/ingest/linkcheck.ts` onto the ATS-feed freshness path. Added
  `postings.missing_strikes` (integer, default 0) and `postings.missing_since`
  (timestamptz, first crossing of the threshold, never moved) as a direct
  analogue of `url_dead_strikes` / `url_dead_since`. `reconcile()` now returns
  three states in place of the old one-shot close: `toIncrementMissing` (absent
  once — strike bumped, posting stays open), `toClose` (absent on the *second
  consecutive* scrape — `closed_at` finally set), and `toResetMissing` (present
  again after a prior strike — counter cleared). Persist applies each in one
  transaction. Verified live: a dry-run crawl against the real corpus on a single
  absence now reports `closed: 0` where the old path would have closed the row,
  and the new columns backfill to 0 on all 3,765 open postings. Applies to every
  scholarship source on the same reconcile path, not just UNL.
- [x] **Remote-only never survived a saved search, in either direction.**
  Fixed. The feed page re-read every filter out of `searchParams` itself,
  beside the `filtersFromParams` call that feeds "save this search" — two
  parsers over one query string — and they disagreed on one key: the feed's
  checkbox posted `remoteOnly=1` while `filtersToQuery` wrote `remote=1`. So
  saving from a remote-filtered feed stored `remoteOnly: false`, and clicking a
  saved remote search produced a URL the feed ignored. **Saved-search alerts
  for those searches had been matching non-remote roles the whole time**, which
  is worse than the UI bug, since it went out by email. Found by instrumenting
  searches for analytics — the event log recorded `filters: ["kind"]` for a
  request that plainly also carried `remote=1`. Fixed at the root rather than
  by renaming a key: the page now derives its filters from `filtersFromParams`,
  so there is one definition of how a filter is read from a URL. Verified live,
  `?kind=internship` 500 rows vs `&remote=1` 94.
- [ ] **No test could have caught that, and the shape of the gap is worth
  knowing.** The round-trip test between `filtersToQuery` and
  `filtersFromParams` passed the whole time — both sides of the pair agreed
  with each other. The drift was between that pair and a *page*, and pages here
  are not unit-testable. Everything the feed page does is now delegated to
  tested functions, which is the structural answer, but the general problem
  stands: a Server Component that reads `searchParams` directly is untested
  surface. Worth a rule — params are parsed in a tested module, never in a
  page — rather than another test.
- [x] **`postings.category` is NULL on all 3,765 rows**, and
  `organizations.vertical` is equally empty. Both are dead columns. The
  category filter was deliberately built on the derived field taxonomy instead.
  Either backfill them or drop them — right now they are a trap for the next
  person who assumes a column with a name means something.
  _Fixed — dropped, not backfilled. Audited first: no insert ever wrote either
  column and no query ever read one (the feed's category filter reads the
  derived `fieldsForPosting` taxonomy; `recruiting_cycles.vertical` and
  `profiles.target_verticals` are live lookalikes and were left alone).
  Migration `0016_drop_dead_columns` applied to the live database and verified:
  both columns gone, both lookalikes intact. There was nothing to backfill
  from — the taxonomy derivation is computed at read time, not stored._
- [~] **A scholarship can score 100 with full confidence; an internship
  essentially cannot.** _Mitigated in three places now, root cause still open.
  Re-measured 2026-08-21 while capping the free feed, and it is worse than the
  digest run suggested: for a **signed-out/empty profile the best internship in
  the entire corpus ranks #1749 of 3,788** — 1,748 scholarships outrank every
  single internship — so an uncapped-but-short list contains no internships at
  all. **A filled profile fixes it**: for a CS student with stated skills the
  best internship ranks #0. So the bias is a cold-start problem, which makes it
  worst for exactly the audience the free tier serves. The digest reserves
  slots per kind, and the free feed now does too (`FEED_MIN_PER_KIND`); the
  underlying question below is unchanged._ Found by the first live digest dry run, which returned
  six scholarships and zero internships for a profile stating software,
  data/ai, product and business. It is structural: `scoreScholarshipFit` has
  **three** dimensions and all three are routinely known, so it reaches 100 at
  3-of-3 confidence, while `scoreFit` has **five** and `term`/`skills` are
  routinely unstated, so a strong internship sits at 3-of-5 and `rankingScore`
  shrinks it toward the prior. Measured that run: best scholarship rank
  **100.0**, best internship **82.0** — of 400 new rows, no internship could
  outrank any of the top scholarships. `rankingScore` is doing exactly what it
  was designed to do; the gap is that "known on 3 of 3" and "known on 3 of 5"
  are not the same confidence and the shrink cannot make them one. The digest
  works around it by reserving `MIN_PER_KIND` slots. **The feed has the same
  bias** and hides it only by showing everything — worth a decision on whether
  the two scorers should be normalised to a common number of dimensions, or
  whether cross-kind ranking should be abandoned in favour of ranking within
  each kind.
- [x] **Sponsor company names were read as degree language, and law/psychology
  were crammed into `business`.** Reported as "I logged back in and it's the
  same scholarships though", after the ingest cron was fixed and 902 fresh
  internships had landed. Two distinct faults, both measured on the live corpus
  against the reporter's own profile (information systems, 21 skills, interests
  software / data-ai / product / **business**):

  _**(1) The sponsor's line of work was treated as evidence about what you must
  study.** `scholarshipFields` fed title + **sponsor name** + eligibility
  through `fieldsFromDegreeLanguage`, so "First Generation College Student
  Scholarship" — an award with no field requirement at all — classified as
  `business` on the word "Law" inside *"The Law Offices of David A. Kadzai,
  LLC"*. Same for "Gravitate Scholarship" via "Siniard Law Injury Attorneys".
  Fixed with `SCHOLARLY_SPONSOR_RE`, an **allowlist** rather than a denylist of
  `LLC`/`Law Firm`/`Agency`: a denylist must anticipate every way a company can
  be named and fails open, while an allowlist fails closed — an unrecognised
  sponsor is simply not read, and the row scores on title and eligibility
  alone. "American Society of Mechanical Engineers" still reads as hardware,
  which is the case that made this a judgement rather than a deletion._

  _**(2) `law|sociology|psychology|political science|public policy → business`
  was an invented match.** None of those is business; the mapping existed only
  because the taxonomy has no key for them. For a student who ticked "business"
  it handed the entire feed to law-firm content-marketing awards — "RMD Law
  Scholarship", "HMW Law Against All Odds", "Burress Injury Law Underdog" —
  each at fit 90-95 on a confident **3-of-3**. Now mapped to nothing, so the
  field dimension goes unknown, is dropped rather than counted as a miss, and
  the row shrinks toward the prior at 2-of-3._

  _**Measured, same profile, before → after: the best internship in a corpus of
  4,690 moved from rank 38 to rank 6** on the paid feed (15 → 4 on free), and
  the law awards left the top entirely. One test changed — it had pinned
  `"open to law students" → ["business"]` — and now asserts the absence, with
  the reasoning written beside it._
- [x] **Two follow-ons this exposed, both still open.**
  _**Content marketing is badly under-tagged.** "RMD Law Scholarship" ($2,500,
  sponsored by RMD Law), "Burress Injury Law Underdog" ($5,000) and "Red Egg
  Marketing Scholarship" ($2,500) are textbook link-building awards and all
  three carry `is_content_marketing = false`; only **123 of 1,879** open
  scholarships are tagged at all. The competition dimension therefore cannot
  down-rank the rows it was built for. A sponsor-name signal (law firm,
  marketing agency, `LLC`) plus a small-award threshold would catch most of
  them — note this is the denylist deliberately rejected for field derivation
  above, which is fine here because the cost of a false positive is one
  down-ranked row rather than an invented field match._

  _**FIXED 2026-09-02.** `classify.ts` had two gaps, both confirmed against the
  live corpus before touching anything: the $1,500 ceiling exempted "Burress
  Injury Law Underdog" ($5,000) and "RMD Law Scholarship" ($2,500) as if a firm
  committing that much couldn't be running a marketing play — a **pinned test**
  had defended that exact call — and there was no marketing-agency signal at
  all, so "Red Egg Marketing" tripped nothing. Raised the ceiling to $5,000
  (still a down-rank tag, not a filter, so a false positive costs one
  mislabeled row) and added a word-bounded `MARKETING_RE` alongside the
  existing legal one, guarded by the same institutional override. The old
  pinned test was updated to match, with the reasoning that changed it written
  beside it rather than silently flipped.

  Measured against the live corpus, not just the fixture: **127 → 157 of 1,912
  open scholarships tagged (+30), zero regressions** — every previously-tagged
  row stayed tagged, confirming the ceiling raise is purely additive. The 30
  include exactly the shape predicted (`Sutton Digital Marketing`, `Industrial
  Marketing Agency Scholarship by RH Blake`, a dozen more $2,000–$2,500 firms).
  Backfilled the live database directly rather than leaving the fix to wait on
  each source's next scrape — some of these sources (CFT, IUP) run
  infrequently enough that "wait for the next crawl" could mean months. A
  second read-only pass after the backfill confirmed the stored column and the
  function agree exactly (157/157, 0 drift either direction) before the
  one-off script was deleted._

  _**The paid feed is worse-mixed than the free one.** FIXED — `page.tsx` had
  `reservePerKind: dailyCapped ? FEED_MIN_PER_KIND : 0`, so the per-kind
  reservation applied **only to the free window** and a paying subscriber got
  the raw ranking plus the full force of the cross-kind bias. Measured before:
  free 15 scholarships / 5 internships, paid **46 / 4**. Applying the flat five
  to both would not have fixed it — five of ten is a 50% floor and five of
  fifty is 10%, so a constant means a different promise at every window size,
  which is how the tiers drifted apart in the first place. Replaced with
  `FEED_KIND_FLOOR = 0.25` and `reservationFor(limit)`, a proportion that holds
  the same promise at any depth and still leaves half the window to the global
  ranking. A window showing everything still reserves nothing._

- [x] **Unbounded short words in the field taxonomy invented field matches.**
  Fixed in `MAJOR_TO_FIELDS`. Unbounded `law` matched **"Delaware"**,
  "Lawrence", "outlaw", "flawless" and "lawn", so every scholarship whose
  eligibility said "must be a Delaware resident" was classified **business**;
  `design` matched "designated"; `math` matched "aftermath"; and `materials`
  matched the phrase "application materials", ordinary scholarship boilerplate.
  Corpus incidence today is small (Delaware 2 rows, lawn 1), but the mechanism
  was wrong under any reading, and a false positive is worse than an unknown —
  unknown is dropped and labelled, an invented match is indistinguishable from
  a real one and silently moves a row up the ranking. Tested against the exact
  prose that produced each one.
- [x] **Two copies of the slot-marker regex.** `lib/github/readme.ts` and
  `lib/linkedin/build.ts` each define their own `SLOT_RE` for
  `[YOUR SPECIFIC DETAIL: …]`, and `lib/cover-letter/types.ts` has a third,
  looser one. The looser one cannot be shared (it matches markdown link labels)
  but the two strict copies should be one exported function.
  _Fixed — the strict scanner now lives once in `lib/cover-letter/types.ts` as
  `markerSlotsFromText(...texts)`, beside `slotMarker` (which defines the
  format) and the deliberately-looser `slotsFromText`. Both generators import
  it; five new tests pin the markdown-link-label case that is the reason the
  strict variant exists._
- [x] **The focus ring assumes the nav is `position: fixed`; it is not.**
  `FocusRing.tsx` marks anything inside a `<header>` as `fixed` and applies no
  scroll offset, on the comment "Only the nav is truly `position: fixed`". The
  nav header is actually `position: relative` in normal flow and scrolls away
  with the page, so the ring for a focused nav element detaches from it as soon
  as the page scrolls. Confirmed live: `body > header` computes to
  `position: relative`. Harmless until a keyboard user scrolls mid-focus, and
  the fixed branch never fires for the element it was written for.
  _Fixed — the heuristic `closest("header")` is replaced by `inFixedContext`,
  which walks the ancestor chain and asks `getComputedStyle` for an actual
  `position: fixed`. That corrects both directions of the old guess: the nav
  (relative) now gets a document-anchored ring that scrolls with it, and the
  apply wizard's overlay (genuinely fixed) gets a viewport-anchored ring that
  stays put — the old check would have gotten that case wrong too. The stale
   "fixed inside the nav" comment in globals.css was updated to match._
- [x] **The header's own text painted over the apply wizard modal.** Reported
  live as "text overlaying the pop up windows." Root cause: `body > header {
  z-index: 20 }` (added to let the tools-menu dropdown out-paint `main`, see
  §5) made `header` a sibling stacking context that now outranks `main` — but
  `ApplyWizard`'s `.wizard-overlay` (`z-index: 9500`) is a *descendant* of
  `main`, not a sibling of `header`. A z-index declared inside a stacking
  context never escapes it: `main`'s own context is capped at `z-index: 2`, so
  no matter how large a number the modal inside it declares, `header` (20)
  still wins wherever they overlap — which is always, since the modal is
  `position: fixed; inset: 0` and therefore covers the header's screen area
  every time it opens near the top of the page. Confirmed empirically before
  touching anything: injecting the real `.wizard-overlay` markup as a child of
  the live `<main>` and hit-testing the header's on-screen rect returned the
  header's own nav text as the paint winner; injecting the identical markup as
  a sibling of `<header>` (a child of `document.body`) correctly returned the
  overlay. **Fixed by portaling the modal** — `ApplyWizard.tsx` now renders its
  `role="dialog"` tree via `createPortal(..., document.body)` instead of in
  place, so it competes against `header` at the root stacking context instead
  of being trapped inside `main`'s. Re-verified the same way after the change.
  Click-outside-to-close, Escape-to-close and `FocusRing`'s fixed-context
  detection are all DOM-ancestry-based (`e.target`/`e.currentTarget`, a
  `window` keydown listener, `parentElement` walked via `getComputedStyle`)
  and unaffected by where in the tree the node is portaled to. Checked every
  other component for the same shape (`position: fixed` + `role="dialog"`) —
  `ApplyWizard` is the only one, so this was not a wider pattern to fix.
  **A second, unrelated symptom reported alongside this ("the back buttons
  aren't working") turned out not to be a code bug at all:** the dev server
  the report came from had been running ~7.5 hours through heavy concurrent
  edits and had a stale Turbopack module for the listing page, throwing
  `ReferenceError: BackLink is not defined` at render — even though the
  import is and was correct on disk. A restarted dev server rendered the page
  correctly on the first try; the back link, and native browser back/forward
  across several hops, both worked with no code change. Worth knowing for next
  time this comes up: a long-lived Turbopack dev process being hot-reloaded
  through a large volume of concurrent AI-driven edits is a real source of
  phantom "X is broken" reports, and the fix is a restart, not a diff.
- [x] **Cover letter drafts came back as hollow `[YOUR SPECIFIC DETAIL: …]`
   placeholders.** The grounding engine only matched a resume's *experience
   bullets* against a posting's skills, using a **tech-only** vocabulary. A
   non-technical resume (and ~70% of postings that carry no skills list at all)
   therefore produced a letter with no evidence to quote, so the generator
   filled it with placeholders — which read as broken. Fixed three ways: (1) the
   skill vocabulary now has a `general` group (retail, customer service,
   warehouse, creative, office skills…) and the skills-list splitter now handles
   ` & ` separators, so a non-tech resume's real skills register; (2)
   `evidenceForPosting` now also cites skills the candidate listed outright when
   the posting names them; (3) when nothing matches, `buildCoverLetterContext`
   falls back to the candidate's most substantive real experience as *honest
   background* evidence (quoted verbatim) instead of a placeholder shell, and
   the generator is told via a new `directMatch` flag not to claim a relevance
   the facts do not support. Verified end-to-end against the owner's own resume:
   letters now stand on real experience with at most one genuine slot
   (portfolio / transcript). 174 unit tests pass; typecheck and lint clean.
- [x] **The apply wizard had too many steps that felt like questions with only
   one answer.** Every attestation was its own "I understand — continue" screen,
   the cover letter and resume were not shown as attached, and facts were
   reviewed on a separate screen the student could not act on. Redesigned the
   wizard to a minimal flow: only genuine clarifying questions (profile gaps the
   wizard writes back to) get their own step; everything else — facts held,
   resume and cover letter as attachments, legal declarations — is folded into a
   single review screen. The student sees what's attached, confirms the legal
   statements once, then opens the employer's real form and submits themselves.
   `planApplySteps` now emits only `gap` / `review` / `handoff` (removed
   `facts`, `attestation`, `letter`). 13 wizard tests rewritten and passing;
   typecheck and lint clean.
- [x] **Every button on the feed took ~6 seconds to respond.** Reported as
  "we need to make the buttons respond quicker", and the cause was not in any
  button. **The feed rendered 500 rows — 4.16MB of HTML — on every request**,
  measured at 6.1s warm while the listing page beside it answered in 0.15s.
  Instrumenting it ruled out the obvious suspects: the SQL is ~345ms, scoring
  and ranking the full 3,788 rows is ~300ms end to end, and `getFeedStats` and
  `getAvailableTerms` are 36ms and 19ms and run in parallel anyway. The six
  seconds was **rendering and serialising 500 rows**, and it was being paid
  twice — once on load, then again on every mutation, because **nine Server
  Actions call `revalidatePath("/")`**. So clicking "save" on one posting
  rebuilt four megabytes of feed before the button could stop saying "saving…".
  _Fixed in two independent places, because either alone leaves half the
  problem. **(1) The feed renders a page.** `FEED_PAGE_SIZE = 50` with a
  `?show=` view preference and a "show more" link; `getFeed` still scores and
  ranks the entire matched set before trimming, so this cannot change what comes
  first — the no-SQL-LIMIT rule is intact and its comment now says why twice.
  `FeedResult` gained `total`, and the marker reads "showing 50 of 3,788 ranked
  matches" rather than a bare count that would read as the size of the corpus;
  it disappears entirely when everything is on screen, so a complete list never
  implies something is withheld. **Measured after: 6.1s → 0.92s, 4.16MB →
  455KB**, and the "show more" link preserves active filters (verified live at
  `?kind=internship&remote=1`, which correctly reports 94 — the same 94 the
  remote-filter fix was verified against). **(2) The buttons stopped waiting at
  all.** `TrackButton` and the tracker's status select are now `useOptimistic`,
  so they move on click and reconcile when the action settles. `useOptimistic`
  rather than a `useState` flag on purpose: it discards itself automatically on
  failure, where a hand-rolled flag has to be cleared by hand and the case
  people forget is exactly the one that leaves a row reading "saved" when the
  write did not happen. The tracker card drives its label and pip from the same
  optimistic value so the whole card moves together — a dropdown reading
  "submitted" above a label still reading "applying" looks more broken than the
  delay did. The three other `getFeed` callers (digest ×2, alerts) all pass
  explicit limits and are unaffected._
- [x] **Clicking a listing did nothing visible, and only the title text was
  clickable.** Reported together as "the redirecting is pretty slow and you
  need to click in an exact spot". Two independent causes, neither of them the
  server being slow.

  _**(1) There was no `loading.tsx` anywhere in the app.** Next's docs are
  explicit: for a dynamic route — which every interesting route here is, since
  they read the session and hit Postgres — "prefetching is skipped, or the
  route is partially prefetched if `loading.tsx` is present", and without one
  "the client must wait for the server response before showing the result …
  this can give the users the impression that the app is not responding". That
  is the whole report: the navigation was not slow so much as **silent**, and
  silence reads as broken. Added a generic `app/loading.tsx` (inherited by
  every route without its own, so the whole product gained instant feedback in
  one file) and a listing-shaped `app/listing/[id]/loading.tsx`. Measured
  after: the skeleton paints **187ms** after the click on a warm route, 391ms
  on a cold one — and both numbers are the *unprefetched* case, see §3. The
  skeletons draw bars only, never a number or a label: a skeleton rendering a
  plausible "94" where the fit score will land has invented a fact for as long
  as it is on screen._

  _**(2) Only the title `<a>` linked to the detail page**, inside a row 163px
  tall. Fixed with a stretched link — `.row-target::after` covers the article,
  and the genuinely separate actions (external apply ↗, score badges, track
  button, "why this score") are lifted back above it with `.row-raise`.
  Measured live by hit-testing a 30-point grid across a real row: **28 of 30
  points now open the listing**, the 2 exceptions being the score badges, and
  all four raised controls verified reachable — the track button with a real
  signed-in session. Verified the navigation itself by dispatching a click at
  50% across / 72% down the row, on empty space well away from the title: it
  resolved to `A.row-target` and navigated. **Not an `onClick` on the
  article**, deliberately — that is not focusable, has no href for the status
  bar, and breaks middle-click, ⌘-click and "open in new tab", which is exactly
  how someone shortlists six internships. The accepted cost is that dragging to
  select text inside a row now starts the link drag instead._
- [x] **The back link was 11px of unboxed text, and nothing that navigates had
  a hover state.** Reported as "make the back button a lot more bigger and
  noticeable… highlight it when you hover… do the hover effect for most buttons
  that will redirect".

  _`BackLink` is on **13 pages** and was `.mono` (0.6875rem) plus an accent
  colour and nothing else — no border, no padding, no hit area beyond the
  glyphs, no hover. The single control that *undoes* a navigation was smaller
  than the timestamps beside it. It is now a real bordered control at 0.8125rem:
  measured live, **186×42px — a 7,705px² hit area against roughly 1,400px²
  before**. Hover fills with `--accent-dim`, borders `--accent`, and **the arrow
  slides 4px left** — the one non-decorative piece of motion here, since
  direction is the whole meaning of a back control._

  _Generalised, per the ask, to everything that navigates. `.btn:hover` now
  **fills** with `--accent-dim` as well as changing its border — a 1px border
  colour change on a dark ground is close to invisible on a trackpad flick (50
  of these on the feed alone). New `.navlink` covers the nav links, the footer
  privacy link and the tools trigger, replacing `mono chrome` **plus an inline
  `color`** — the inline colour is why these could not simply be given a hover
  rule, since it out-ranks the stylesheet and would have silently defeated it.
  The class owns the resting colour so the hover can win. Verified the nav does
  not reflow on hover: with a permanently-present transparent border, hovering
  `tracker` moved only `tracker`, by the 1px `.press` offset, and every other
  link stayed at its exact pixel._

  _**A pre-existing bug fell out of this.** The tools trigger carried both a
  `.mono` class and an inline `font: "inherit"`, and the inline rule won — so
  "tools" had been rendering at the header's inherited size while
  `tracker`/`resume`/`profile` beside it rendered at 11px. Visible in any
  screenshot of the nav once you know to look. Dropping the inline `font` fixed
  it; all six nav items now measure 11px._
- [x] **The feed ordering was frozen, because ties resolved to raw database
  order.** _Closed 2026-09-03 — see the new entry immediately below, which
  measured what the rotation actually bought and replaced the mechanism. The
  original text is kept because its measurement is still the reason any of
  this exists._ Second half of the "same scholarships every time" report — the first
  half was the week-old corpus (§1, `DATABASE_URL`). Measured against the live
  corpus for the most-filled profile on the account, before writing anything:

  _**1,607 of 4,012 open rows score a perfect fit of 100.** That is the
  "unknown is dropped, never scored as a miss" rule working exactly as
  designed — a row known on one dimension that happens to match is a 100.
  `rankingScore` correctly shrinks those toward the neutral prior, but they all
  shrink to **the same place**: **1,529 rows share the single sort key 68.4**
  (fit 100 at 1-of-3, timing 63 at 1-of-3). Even in the well-differentiated
  head, **37 of the first 50 ranks sat in a tie group larger than one.**
  `Array.prototype.sort` is stable in V8, so every one of those ties resolved
  to Postgres row order — which never changes. The feed could not move even
  after new rows arrived._

  _Fixed with a deterministic daily rotation as the **final** tiebreaker
  (`score/rotation.ts`, FNV-1a over `id:day`, no dependency). It is reached
  only when blocked status, the fit/timing sort key **and** the timing score
  are all equal, so it can never promote a worse-matching posting — the same
  bound the timing bonus carries. It is stable within a UTC day, so "show more"
  pages consistently and a refresh does not reshuffle under the reader; one
  `day` is computed per request, for the same reason `buildFeedItem` takes one
  `now`. Rotating is the honest option rather than a gimmick: inside a tie we
  hold no evidence for preferring either row, so a fixed database order is
  equally arbitrary and merely staler. It also makes the free tier's
  "re-ranked daily" claim true, which for the 1,529-row plateau it was not._

  _**Marked `[~]` because the measured effect on the head is small, and
  overstating it would be the same error as the claim it replaces.** The head
  is genuinely well-differentiated — ranks 0–4 are singletons — so rotation
  correctly does nothing there. The tie group at ranks 5–19 **ends exactly at
  the free-20 cut**, so a free viewer sees the same 20 rows in a different
  internal order, not new ones; the group at 43–52 straddles the paid-50 cut,
  so a paid viewer turns over ~3 rows a day. Where it genuinely pays off is
  deeper in the list, which is where the 1,529-row plateau lives. **The thing
  that actually puts new rows in front of a student is the corpus updating**,
  which is §1. Left open: if real day-over-day turnover in the top 20 is
  wanted, that is a product decision about deliberately loosening the head's
  ordering, not a tuning change._

- [x] **A signed-out visitor saw 14 distinct rows in 30 days, out of 5,164.**
  Reported a third time — "every single time that we hop onto the site, it's
  the same scholarships and internships list … that needs to be consistently
  refreshing even for the people that aren't specifically signed in". The two
  previous attempts (the daily rotation above; the ingest cron in §1) had both
  landed and neither moved this, so it was measured end to end before anything
  was written.

  _**What the corpus said.** For a signed-out visitor the free window of 10
  turned over about **one row a day** and the top 20 was **identical a week
  later**; across 30 days a visitor could reach **14 distinct rows of 5,164**,
  0.27% of the corpus. Meanwhile **45 of the first 50 ranks already sat in a
  tie group larger than one** — which is the paradox that explains why the
  rotation could not help. It is correctly bounded to **exact** ties, and the
  head was not separated by evidence, it was separated by arithmetic noise:
  rows 0 and 3 were ordered by **one point of a timing score resting on 2 of 3
  signals**, rows 2 and 5 by a 5.3-point fit gap that existed only because a
  different one of three dimensions happened to be the computable one._

  _**Ingestion cannot fix this and it is worth recording why.** `ingest-fast`
  is scheduled every 20 minutes and actually runs every 3–5 hours (observed
  16:40, 12:35, 07:47, 02:55, 23:51 UTC — GitHub's scheduler, not our code),
  and a run adds 0–73 rows. Even running perfectly it is ~100 new rows a day
  against 5,164. **The ranking has to do this work; the crawler cannot.**_

  _**The rule that fixed it:** ranking precision may not exceed the evidence
  the ranking rests on. `score/evidence.ts` measures how many points of the
  scale are meaningful for **this** request — the mean distance the confidence
  shrink actually moved these rows — and displaces each row by a deterministic
  amount inside half of it, seeded from the same daily seed `rotationRank`
  already uses. Two rows swap only if they were within one resolution of each
  other; at full confidence the resolution is 0 and the ranking is
  bit-for-bit what it was before. Live: **30.1 points signed out, 18.5 for a
  filled CS profile**, so the feed sharpens itself as it learns about someone
  without anyone choosing the two behaviours separately._

  _**Measured after, signed out:** free window of 10 goes 14 → **26 distinct
  rows over 30 days** and 8-of-10 unchanged daily → 4-of-10; a window of 50
  goes 52 → **255**. Top-20 mean fit 97.2 → **94.0, minimum 84**, so the
  freshness costs almost nothing in match quality. A filled CS profile keeps
  **mean fit 97.7** and gets a narrower resolution, as intended._

  _**Two designs were built and rejected by the corpus first, and both are
  recorded in the module because a test written from the same assumption would
  have passed either.** (1) **A per-row band width** is not order-preserving:
  a row at 1 of 5 dimensions (key 60.0) banded **above** a row at 2 of 3 (key
  66.7), promoting the row we knew less about. (2) **A grid** has boundary
  cliffs: with a 30.1-point spacing the top band came out holding **exactly 12
  rows** while the next held 1,989, because the grid line fell at 75.15 and a
  2.5-point difference decided membership of a band that was supposed to mean
  "we cannot resolve 30 points". A jitter has no boundaries and no inversions —
  both are asserted by test, and all three sabotage runs (amplitude too large,
  unscoreable rows counted, displacement not centred) were confirmed to fail
  the suite before it was believed._

- [x] **Timing had no weight at all on the free tier, which is the tier that
  complained.** Fallout from the entry above rather than a separate bug.
  `TIMING_PRIORITY_POINTS` is 0 on free, so timing entered a free ranking only
  as an exact-tie breaker — and timing is **the only evidence in the whole
  ranking that changes from one day to the next**, because a signed-out fit
  rests on award size and a spam flag, both of which are fixed facts about the
  posting.
  _Timing now gets an authority of `resolution / 4 + timingPoints`: it is
  evidence, so it may reorder rows inside the region fit has admitted it cannot
  resolve, and no further — which is what keeps it from becoming the fit/timing
  blend this project measured and rejected in Session 4. The plan's entitlement
  **stacks on top rather than replacing it**, so paid still buys strictly more
  timing authority: measured live, paid and free top-20s now share 16 of 20 in
  a different order, where an intermediate version of this work had them
  **byte-identical** and the paid feature genuinely inert._

- [ ] **The remaining ~0.9s of feed time is the rank-everything design, and it
  is not obviously wrong.** `getFeed` fetches all 3,788 matched rows on every
  request because ranking is in memory and a pre-rank SQL `LIMIT` would let one
  kind crowd the other out of the top N — the feed's whole reason for existing.
  That floor is ~300ms of the ~0.9s; the rest is rendering 50 rows in dev, and
  Turbopack dev is materially slower than a production build, so the deployed
  number will be lower. If it does need to come down further, the precedent is
  `getCompletionCorpus`'s five-minute in-process memo — the corpus is identical
  for every visitor and changes at most every 20 minutes on the `ingest-fast`
  cadence — but caching a *filtered* row set is more complex than that one and
  should not be done speculatively. Measure on production first.

- [x] **The site served `create-next-app`'s Vercel triangle as its favicon,
  ahead of the Instela mark.** `src/app/favicon.ico` has never been
  touched since the initial commit `bba15c3` — it is the default black circle
  with a white triangle — and Next's `app/favicon.ico` file convention emits a
  `<link rel="icon">` for it automatically, *in addition to* the
  `metadata.icons.icon = "/instela-mark.svg"` declared in `layout.tsx`.
  Verified against the served HTML rather than assumed, and both are present:

  ```
  <link rel="icon" href="/favicon.ico?..." sizes="256x256" type="image/x-icon"/>
  <link rel="icon" href="/instela-mark.svg"/>
  ```

  The `.ico` is emitted **first and carries an explicit `sizes`**, so which one
  a given browser paints is its own choice rather than ours — which means the
  rebrand can look complete on one machine and show another company's logo on
  the next. **The fix is to delete `src/app/favicon.ico`**, not to add
  precedence: the file convention has no "off" switch, so as long as the file
  exists the tag exists.

  _Fixed by **regenerating** the file rather than deleting it. Deleting would
  have left `/favicon.ico` answering 404, and that path is still requested
  directly — by link unfurlers, feed readers and browsers that never parse the
  HTML — so the icon would simply have gone missing in every one of those
  places instead of being wrong in one. `npm run build:mark` now writes both
  `src/app/favicon.ico` (16/32/48, PNG payloads) and `public/instela-mark.svg`
  from the same grid. Verified against the served page: both `<link rel="icon">`
  tags now resolve to the same mark, and `/favicon.ico` answers 200 at 721
  bytes rather than the 25,931-byte default._

- [x] **The tab mark and the header mark were two different characters.**
  `public/instela-mark.svg` (16x16, arms out, a mouth bar, knocked-out eyes)
  and `src/components/chrome/Mascot.tsx` (10x10, rounder, one eye, no mouth,
  and animated — it blinks, tracks the cursor and hops on click) were drawn
  separately and do not resemble each other. Neither is wrong; there are just
  two of them, and the one a student meets in the browser tab is not the one
  they meet in the nav. Worth picking one silhouette and deriving the other
  from it — the Mascot's grid is the harder constraint, since it has to stay
  legible at 26px and readable in three facings.

  _Fixed by making the Mascot's grid the definition and generating the other
  from it, rather than by redrawing one to match. The grid moved to
  `src/components/chrome/mascot-grid.ts` (a plain `.ts` module, so a test and a
  script can read the same data the component renders — the split
  `admin/allowlist.ts` and `pricing/tiers.ts` already make), and
  `npm run build:mark` emits the SVG and the ICO from it. **The drift guard is
  the point, and it was checked by breaking it**: `mascot-grid.test.ts` reads
  the published SVG back, reconstructs its cells and compares them to
  `mascotCells(RESTING_POSE)`; editing one row of the grid without regenerating
  fails with the message `run npm run build:mark`. It also asserts the literal
  hex still equals `--accent` / `--accent-lite` in globals.css, which is the
  one duplication that cannot be removed — an SVG loaded as a favicon has no
  page to inherit a custom property from. 7 tests, 714 total._

  _**The 480px supersample in the generator is not "big enough", it is exact.**
  480 is a whole multiple of the 10-cell grid and of 16, 32 and 48, so every
  cell is an integer block of source pixels and every icon pixel averages an
  integer block. Scaling 10 cells straight to 16 gives some cells 2px and
  others 1px, and the mark is bilaterally symmetric — that lands as one arm
  visibly fatter than the other, which is the first thing anyone would notice._


- [x] **The background grid has been invisible on every page since it
  shipped.** `WarmGrid` draws a full-viewport canvas at `z-index: -1`; measured
  live it was painting **1,136,592 of 1,296,000 pixels** every frame, and none
  of it ever reached the screen. The cause is CSS paint order, not the canvas:
  `globals.css` set `background: var(--bg)` on **both `html` and `body`**, and
  a `z-index: -1` child of `body` paints in the root stacking context's
  negative layer (paint step 2) while `body`'s own background box is an in-flow
  descendant background (paint step 3). Step 3 wins, so `body`'s opaque
  background covered the grid completely.

  _Found by screenshotting the background with the page content hidden and
  getting a flat black frame back, then confirming the mechanism directly:
  setting `document.body.style.background = 'transparent'` in the live page
  made the entire lattice appear with nothing else changed. Not a regression
  from the constellation rewrite — the previous dot grid used the identical
  `zIndex: -1`, `globals.css` was untouched by that work, and both backgrounds
  predate it._

  _Fixed by dropping the background-color from `body` and leaving it on `html`,
  which is the one that propagates to the viewport anyway; the duplicate was
  doing nothing except hiding the canvas. A comment on the `body` rule says so,
  because re-adding a background there would silently hide the grid again and
  nothing would fail. The reduced-motion static tile is unaffected — it sets
  `background-image` on `body`, and there is no canvas to cover in that
  branch._

  _**The general lesson is worth more than the fix:** a background effect that
  renders correctly and is never seen fails silently in both directions — no
  error, no visual, and unit tests cannot see it. It was caught only by looking
  at the rendered page with the content stripped away, which is the "run it and
  read the output" doctrine applied to something with no output to read._

- [x] **The site is not usable on a phone, and it is the nav — not the pages.**
  Measured 2026-08-24 in Chrome at an emulated 390x844 iPhone viewport
  (`mobile,touch`, DPR 3), not by reading the CSS. **Every page's content is
  already responsive**: `main` has *zero* elements overflowing the viewport on
  the feed, `/pricing` and a listing page, feed rows reflow to a single column
  at 350px wide, and the enlarged back link survives at 152x42. The failure is
  entirely in the shared header, so it is on every page at once.

  _**The page overflows horizontally by 198px, and `sign in` is off-screen.**
  Document `scrollWidth` is 588 against a 390 viewport. The nav's right-hand
  group runs from x=151 to x=588: `dev` is half off the edge, `pricing` starts
  at 440, and `sign in` sits at 537–588 — **entirely past the right edge, on
  the one page a new visitor lands on.** Confirmed as the sole cause by hiding
  that one group, which takes `scrollWidth` from 588 straight back to 390._

  _**Root cause 1 — `.eyebrow` silently defeats Tailwind's `hidden`.** The
  tagline is marked `hidden lg:flex` and is nonetheless `display: flex` at
  390px, measured. `.eyebrow` and `.hidden` are both single-class selectors, so
  specificity ties and **source order decides** — `globals.css` defines
  `.eyebrow { display: flex }` after `@import "tailwindcss"`, so it wins. The
  result is a five-line tagline stacked inside a 72px header. Worth knowing as
  a general trap: **every hand-authored class in globals.css that sets
  `display` outranks Tailwind's display utilities on the same element**, so
  `hidden`/`block`/`flex` cannot be trusted on `.eyebrow`, `.brand`, `.btn`,
  `.backlink` or `.navlink` without checking._

  _**Root cause 2 — fixing that is not enough, which is what decides the shape
  of the fix.** With the tagline hidden the header still overflows by **68px**:
  brand 115 + items 236 + gaps > the 350px of inner width a 390 viewport leaves
  after the 20px gutter. And that is the **signed-out** nav carrying four items
  (tools, dev, pricing, sign in) — a signed-in admin carries seven. So this
  needs a real mobile nav (a disclosure, or the same collapse `ToolsMenu`
  already does for the three tools), not a CSS one-liner. Note the FIXES.md §5
  warning that the nav was already over-full **at desktop width** predicted
  exactly this._

  _**Root cause 3 — FIXED, and it was `WarmGrid`'s canvas rather than the
  cursor trail** (the trail is built from divs and has no canvas at all; the
  original entry named the wrong component). The finding itself was right and
  re-measured at DPR 3: a **588px viewport got a 1176px canvas**, exactly 2x.
  `position: fixed; inset: 0` does not stretch it, because a canvas is a
  **replaced element** — `width: auto` resolves to its intrinsic size, which is
  the `width` attribute we set to `viewport x dpr`, and `right: 0` is then
  dropped as over-constrained. At DPR 1 the two values coincide, which is
  exactly why this never showed on a desktop. Fixed by setting `width: 100%`
  and `height: 100%` explicitly; re-measured after, CSS size 588x1273 against a
  588x1273 viewport with a 2x backing store. **The `(pointer: coarse)` half is
  handled too** — the grid keeps its texture on touch (it is the page's
  background, not only a cursor effect) but skips the physics and the
  `mousemove` listener entirely, so it renders once and stops: measured 0 draws
  over 1.5s idle on an emulated iPhone._

  _**Not measured, and not to be assumed fine:** every signed-in page
  (`/profile`, `/resume`, `/tracker`, `/admin`) — auth is magic-link only, the
  same gap as §3 — and the apply wizard's modal, which is the classic mobile
  failure and is portaled to `document.body` with `position: fixed`._

  _**FIXED 2026-09-02 — root causes 1 and 2, together.** Built a real collapse
  rather than patching the bar in place: `src/components/chrome/MobileNav.tsx`,
  a hamburger toggle shown only below `lg` (`Nav.tsx`'s desktop group is now
  `hidden lg:flex` as a whole), opening a full-height panel that carries every
  item the desktop bar does — tools, dev (when configured), pricing, and
  tracker/resume/profile/admin or sign-in depending on session. `lg` was
  chosen deliberately over a narrower cutoff: the eyebrow already toggled
  there, and picking anything tighter would have meant computing exactly how
  many nav items a signed-in admin needs room for. Root cause 1 needed no
  change to `.eyebrow` itself — the fix is structural, not a specificity fight:
  wrapping the whole group in a `hidden lg:flex` **ancestor** means a
  `display: none` parent never renders its children regardless of what display
  they individually request, so `.eyebrow`'s own `display: flex` never gets a
  chance to matter. The general trap (a hand-authored `display` rule in
  globals.css outranks a Tailwind utility on that *same* element) still stands
  for any future one-off use of `hidden`/`flex` directly on `.eyebrow`,
  `.brand`, `.btn`, `.backlink` or `.navlink` — nothing here removes it, this
  just avoided tripping it again.

  Verified live at 390×844 (DPR 3): `document.documentElement.scrollWidth`
  equals `window.innerWidth` exactly (390, was 588 — **0px of overflow**, was
  198px), the toggle measures a real 44×44, and opening the panel puts every
  item on screen at 350px wide with zero console errors. Re-verified at
  1440×900 that the desktop bar is byte-for-byte unchanged: eyebrow visible,
  tools menu, dev chip, pricing and sign-in all present, toggle absent.
  `document.elementFromPoint` at three points inside the open panel's visible
  area all resolved to the panel or a link inside it, confirming the fixed
  overlay actually paints solid rather than just measuring correct in the box
  model. `npm run check` — typecheck, lint, 730 tests — passes unchanged.

  Still true and still open: every signed-in page above remains unverified
  with a real session (§3), and the tap-target item directly below this one is
  only partly closed by this fix — see its note._

- [x] **38 of 61 interactive elements are under the 44px tap-target floor**, on
  the feed at 390px. Apple's guideline is 44x44 and WCAG 2.2 AA is 24x24; the
  nav links measure 23–31px tall and **the filter checkboxes are 13x13**, which
  fails both. Recorded rather than fixed because raising a control's hit area
  is a visual change to a design system with deliberate density, not a
  mechanical edit — the `.backlink` enlargement was the precedent and it was a
  judgement each time. The checkboxes are the ones actually worth doing: a
  13px target is a miss-and-retry on a real thumb.

  _**The nav's share of the 38 closed as a side effect of the mobile nav
  fix above, not attempted directly.** The 23–31px links this entry measured
  were the old cramped bar's items; at 390px those no longer exist — replaced
  by a 44×44 toggle and a panel whose rows measure 44–66px each (verified
  live)._

  _**The filter checkboxes — the ones this entry actually called worth
  doing — are now fixed directly.** New `.check-row` class in globals.css:
  the checkbox itself grows modestly (13px → 18px, still visually compact),
  and the label wrapping it gets `min-height: 44px` so the whole row, not just
  the glyph, is what a thumb lands on. No negative-margin trick to hide the
  growth — these wrap (`gap-x-5 gap-y-2`), and a margin large enough to reach
  44px invisibly would have overlapped an adjacent wrapped row's own hit area
  by more than the 8px gap covers. The honest tradeoff is a visibly taller
  row, the same call `.backlink` made growing out of 11px of bare text.
  Applied to all ten checkboxes in `FilterPanel.tsx` — the six interest
  checkboxes in the signed-out profile block and the four inside the filters
  disclosure (remote / hide ineligible / exclude marketing / show closed).

  Verified live at 390×844: all ten measure exactly 44px tall with an 18×18
  visible box, and a pairwise overlap check across all ten wrapped rows found
  zero — the taller rows simply wrap onto their own line rather than
  colliding with a neighbor. Re-verified at 1440×900 that desktop is
  unaffected: one row, evenly spaced, no visual regression. `npm run check`
  — typecheck, lint, 730 tests — passes unchanged._

---

- [~] **Remodel Phase 1 overflow audit (2026-11-01): one real overflow found
  and fixed, on `/resume`.** Measured in Chromium, in a browser that held a
  local signed-in session, at 390, 430, 768, 1024 and 1440px across `/`,
  `/explore` (both kinds), `/pricing`, `/github`, `/linkedin`, `/essay`,
  `/extension`, `/how-we-verify`, `/privacy`, `/tracker`, `/profile`,
  `/resume`, `/portal` and `/onboarding`. The only failure: `/resume` at 390
  and 430px, where the `white-space: nowrap` "place · dates" line beside each
  entry title pushed the page to 441px. Fixed in `globals.css`
  (`.resume-entry-head` wraps; the meta may break below 640px); re-measured, no
  overflow at any width. No console errors on any route. **Still unmeasured:**
  the apply wizard modal, signed-out `/login`, and real iOS Safari, where the
  plan's original "mobile clipping" observation may have come from — get the
  device and route it was seen on before calling Phase 1 done.

## 3. Never verified with a real signed-in session

- [ ] **`/resume/smart` (2026-11-15).** The Smart Resume converter. **Deployed 2026-11-15** as `0a8221b` on local branch `deploy/smart-resume`: `ec80731` (what production ran) plus only the Smart Resume diff, built from a clean worktree after `npm run check` passed (1,335 tests). The Nov 12 upgrade-prompt commit `3514da0` was deliberately left out at the owner's choice and is still unreleased; `/live` still 404s in production. Verified signed out on instela.org: pricing lists Smart Resume (Free 1 every 30 days, Pro unlimited + PDF), `/resume/smart` redirects to sign-in, and a live internship listing shows the "06 — smart resume" section. The pure module has 15 tests and was run read-only over the 5 newest resumes in the live database against a real Software Intern listing (that run found the per-entry cap trimming a resume that already fit one page; fixed and pinned). `SmartResumeSheet` was rendered to HTML against the same resumes, and signed out the route redirects to `/login`. Never loaded signed in: the Free "convert my resume" click (`run=1`) spending exactly one allowance, the replay on reopening, the upgrade wall on a second listing in the same period, Pro converting on load with the print button, and the Free print notice actually replacing the sheet in a real print preview.

- [ ] **`/admin/sources` (2026-11-03).** The source-health portal. Its report ran against the live database and the page was rendered locally with `requireAdmin` stubbed for one request and then restored; signed out it shows the not-found page. Never loaded by a signed-in admin, and `ADMIN_EMAILS` is still unset on Vercel (§1), so in production it 404s for everyone.

- [x] **The mobile swipe sheet has only been driven with synthetic pointer events (2026-11-02).** _Moot 2026-11-03: the Cards deck was taken out of Explore (pivot to Scout), so nothing renders this sheet. If Cards returns, the unverified items below return with it._ On screens ≤900px the Cards deck (`OpportunityDeck`) is a bottom sheet that rises on its own, with swipe-right-to-save, swipe-left-to-skip and drag-down-to-minimize. Verified in Chromium at an emulated 390×844 touch viewport signed out (save, skip, snap-back on a short drag, minimize, reopen, scroll lock, no console errors; desktop unchanged). Not verified: a real finger on real iOS Safari/Android Chrome (rubber-banding, the `100dvh` sheet height against the collapsing URL bar, vertical-scroll-vs-horizontal-swipe feel inside a long card), and the signed-in save path from a swipe (same §3 gap as the tracker).

- [~] **Guided onboarding: real email verification, authenticated resume parsing, and final account persistence still need a real signed-in walkthrough.** Added 2026-10-26. _Updated: authenticated browser tests created isolated synthetic Supabase users without sending mail, uploaded actual HTML/DOCX/PDF bytes, verified stored resume rows and autofilled school/major/GPA, saved medical/custom interests and the final profile, and cleaned up test accounts. Image and scanned-PDF OCR also passed. Real delivered email-code verification and university SSO still need configured senders/institution connections and real institutional test accounts._

Auth is **magic-link only**, so every signed-in page below has been verified by
unit test, by accessibility snapshot, or through a temporary preview route —
never driven end to end with a real session. This is one login away from being
closed out and is the largest untested surface in the project.

- [ ] **`/portal` signed in with a real session.** Built 2026-11-01. Two halves
  were each verified, never together. The query (`getPortalActivity`) ran
  against the live database for a real test account and returned correct
  counts and dollars; the rendering was checked in a browser with fixture rows
  through a temporary route (since deleted). What has not happened is a
  signed-in student loading `/portal` and reading their own numbers. Signed out
  and on both plans (Pro forced with `DEV_TIER`) the page and its locked/open
  tiles were driven in a browser, and `/portal/navigate` was checked at 1440,
  1100 and 390px.

- [ ] **The optimistic status controls, on failure.** `TrackButton` and the
  tracker card now update on click and let `useOptimistic` roll back if the
  action rejects. The happy path is unverifiable without a session and the
  **failure** path doubly so — it needs a signed-in session *and* a rejected
  write. Worth forcing once (temporarily make `setStatusAction` return an
  error) to confirm the button reverts to "save" and the card's select, label
  and pip all snap back together rather than stranding one of the three.
- [ ] **Link prefetching has never been observed working, because `next dev`
  disables it entirely.** `RowLink` warms `/listing/[id]` on hover rather than
  on viewport, because the feed renders 50 rows and Next's docs name that exact
  case ("large lists of links"). Measured 2026-08-21 against the live feed: a
  real pointer hover fired **zero** prefetch requests. That is not the prop
  being wrong — it is structural, and worth recording because it is not in the
  docs. `client/components/links.js` initialises every link with
  `isVisible: false` (:141), the only thing that ever sets it true is
  `onLinkVisibilityChanged` (:228), and that function returns early when
  `NODE_ENV !== "production"` (:218, comment: "disabled in development …
  because it requires compiling the target page"). So `isVisible` can never be
  true in dev, and `rescheduleLinkPrefetch` takes its `if (!instance.isVisible)`
  branch and **cancels** the task (:254). The hover path (`onNavigationIntent`)
  needs no dev guard of its own because the flag it depends on is unreachable.
  **Consequences:** the skeleton timings recorded in §2 are the unprefetched
  case, so production should be faster rather than slower; and anyone
  re-measuring in `npm run dev` will see no prefetch traffic and must not
  conclude the prop is broken. **To close: measure once on a production build
  or on Vercel** — confirm a hover fires one RSC request for that listing and
  that a second hover does not repeat it.
- [ ] `/resume` — the editor renders, decode logic is tested, never driven.
- [ ] `/profile` — including the new presence prompt, the two link fields, and
  the new email-preferences panel (its action is separate from the profile
  form's, and that separation has never been exercised with a real session).
- [ ] `/listing/[id]/apply` — the application packet.
- [ ] **The apply wizard on `/listing/[id]`** ("apply with Instela" button).
  The step plan, prompt mapping, progress math and confirmation composer are
  unit-tested (13 tests in `lib/apply/wizard.test.ts`), and the page compiles
  through a production build — but the modal itself, the gap write-backs into
  the profile, and the final mark-applied stamp have never been driven with a
  real session. Verify alongside the packet page it sits beside: open the
  wizard, answer a gap, confirm an attestation, walk to the hand-off, and
  confirm the tracker stamps `applied` exactly once.
- [ ] `/github` signed in — the README generator filling from profile + resume,
  and the stored-handle fallback.
- [ ] `/linkedin` signed in — the builder filling from profile + resume.
- [ ] Saving a profile and confirming `github_username` / `linkedin_url`
  round-trip through the form.
- [ ] **`/admin` with a real admin session.** The page was rendered against
  real data by temporarily stubbing `requireAdmin`, and the guard was verified
  to 404 both with and without `ADMIN_EMAILS` set — but the two have never been
  exercised together. The hide / unhide / resolve actions have never been
  clicked, and the metrics panel has never been seen in a browser (the same
  numbers were verified through `npm run metrics`, which needs no session).
- [ ] **Filing a report end to end.** The validation is tested and the queue
  renders seeded rows, but no report has been submitted through the form.
- [ ] **Account deletion.** Never run, deliberately — the only way to test it is
  to destroy a real account. Verify on a throwaway account before anyone else
  has one: confirm all seven cascades fire, that `auth.users` is gone, and that
  the `deleted=partial` branch reads correctly when
  `SUPABASE_SERVICE_ROLE_KEY` is unset.
- [ ] **The browser extension, end to end in Chrome.** Everything testable
  without a browser has been tested and everything verifiable against live data
  has been verified — 616 unit tests including the source-level safety
  invariants; `findPostingByUrl` resolving 16/16 real postings across four ATS
  families and four URL shapes; the field matcher run over the *actual* DOM of a
  live Greenhouse form (tripadvisor 8043141) and a live Lever form (waabi), which
  is what found the four bugs recorded in §6; `/api/extension/packet` answering
  401 signed out and 400 with no `url`. **What has never happened is the
  extension being loaded into Chrome and driven with a real session**, which is
  the same magic-link gap as everything else in this section. Specifically
  unverified: that the packet endpoint returns real values with a live cookie,
  that `setNativeValue` actually satisfies React's change tracking on
  Greenhouse/Lever/Ashby (the failure mode is a field that looks filled and
  submits empty — the reason that function exists, but it has only been reasoned
  about, not watched), that the amber highlighting lands on the right boxes, and
  that "I submitted this" stamps the tracker exactly once. **Do this first** —
  it is one login and one `load unpacked` away.
- [ ] **The embedded apply path, with the extension actually loaded.** Built
  2026-08-20. What is verified: the frame renders inside an Instela page, the host
  banner and escape hatch are correct, 24 live form fields are present in the
  frame, and — after a bug fix — the no-extension fallback correctly disables
  the button and explains itself. What is **not** verified is every line that
  needs Chrome to have the extension loaded: that `all_frames: true` really
  does inject the content script into the embedded frame, that the origin check
  admits Instela and rejects everything else, that a fill inside the frame reports
  back, and that the amber marks land on the right boxes. Playwright is not a
  dependency of this project and this codebase refuses dependencies, so the
  extension could not be loaded from the harness — it needs a human running
  `load unpacked`. **Test the rejection direction too:** serve a page from a
  non-Instela origin that frames the same Greenhouse form and posts `INSTELA_EMBED_FILL`
  at it; nothing must happen.
- [ ] **Lever's hCaptcha never actually minted a token in a frame — so Lever is
  withheld from the embedded path until it does.** Greenhouse's reCAPTCHA did
  (2382 chars, framed and top-level identical), and Lever matched top-level on
  every initialisation measure — `checksiteconfig` `200 pass:true`, challenge
  frames, response field — but invisible hCaptcha only executes on a real submit
  gesture, so the token itself is unproven. It is listed in
  `EMBED_WITHHELD_HOSTS`, applies through its own tab, and loses nothing it had
  before. **To close it:** submit one real application through an embedded Lever
  form and confirm it lands, then move `jobs.lever.co` from
  `EMBED_WITHHELD_HOSTS` into `FRAMEABLE_ATS_HOSTS` and flip the expectation in
  `apply-url.test.ts`. Worth doing deliberately, once, on a role the student
  actually wants — not as a throwaway test that wastes an employer's time. That
  is 165 open rows waiting on one observation.
- [ ] **Only Greenhouse and Lever forms have been read; Ashby and
  SmartRecruiters have not.** The matcher is signature-based so it is not
  per-ATS, and both of those were verified for *URL resolution* — but their form
  DOMs have never been walked, and every ATS read so far produced at least one
  bug that reading it was the only way to find. Run the same extraction over one
  Ashby and one SmartRecruiters application page and add the findings as tests
  beside the existing ones.

---

## 4. Honesty and trust debt

Things that are currently true but should not stay true.

- [ ] **The merit-awards tools rest on 8 listings (2026-11-03).** "College merit awards" is not a stored category: the feed's merit filter (`lib/feed.ts`, `meritOnly`) keeps scholarships whose title, eligibility or description contains the word "merit". Measured on the live corpus through `/explore?kind=scholarship&focus=merit`: **8 open results**, and **0** once any field such as "Engineering" is added. So the new merit Scout makes its field optional and starts without a remembered one (`lib/scout/focus.ts`, `ScoutWorkspace`), and its empty state says why, but the tool is only as full as that word match. The structured merit-aid data (`0028_merit_aid`, Merit aid Stage 1 in §1) is what would widen it, and is unverified and unapplied. The portal's "College merit awards" tile and the Explore header button both lead to this Scout.

- [x] **No privacy policy.** Fixed — `/privacy`, written from the schema and
  linked from the footer. Writing it surfaced two things worth keeping in mind:
  the upload form's "we keep only the structured result — not the file" was
  **false for `.txt`/`.md` uploads** (fixed in the same commit), and a policy
  promising deletion needed a deletion path, so `deleteAccount` was built.
- [x] **No "report this listing" button.** Fixed — six reasons, sign-in
  required, `asks_for_payment` sorts to the top of the admin queue.
- [x] **No HTTP dead-link check on apply URLs.** Fixed — `npm run check:links`
  plus a twice-daily workflow. Flags, never closes. The first real run found
  2 of 400 answering 403, both scholarships.com behind a WAF and alive, which
  is exactly why 403 is treated as no information.
- [x] **No web admin view.** Fixed — `/admin`, a triage queue rather than a
  review gate (see the roadmap line for why a gate is the wrong mechanism for
  a live-polled corpus). Fails closed on `ADMIN_EMAILS`.
- [ ] **"10,000+ students helped" on the landing page is an owner-stated
  figure the database cannot back up.** Added 2026-10-26 at the owner's
  instruction, who says the students were helped outside the app. Measured
  the same day: `profiles` holds 10 rows, all test accounts, and nothing in
  the schema records an outcome (an interview, an award), so no query could
  reproduce it. Shipped as the constant `STUDENTS_HELPED` in `src/app/page.tsx`
  with a comment saying so, rendered as a floor ("10,000+"), and labelled
  "students helped" rather than "landed interviews / won scholarships" —
  outcomes are a stronger claim than anything we track. **Why it is recorded:**
  every other number on that page is something we counted and has its
  definition printed beneath it; this one is the exception, and `/privacy` and
  `lib/metrics/types.ts` both promise not to cite anything below ten real
  users. If it is ever challenged, the answer has to come from wherever those
  students were actually counted (a prior product, a campus program, a sign-up
  sheet) — keep that source somewhere findable, since this repo does not hold
  it.

  _**2026-11-01: no longer displayed.** The remodel plan moves it out of the
  live metrics row "until its basis is explained", so the landing row now shows
  three counted numbers (open internships, open scholarships, found all time)
  and the constant was deleted. Reinstate it only with its source named._

  _**2026-11-02: reinstated at the owner's instruction, source still not
  named.** The landing row is now "10,000+ students helped", open internships
  (counted), and "50,463 opportunities found, all time" — **also an
  owner-stated constant** (`OPPORTUNITIES_FOUND` in `src/app/page.tsx`), shown
  in place of the live `foundAllTime` count. That live count is not shown
  anywhere on the page now, and the hard-coded figure will not grow as ingest
  adds rows. Open scholarships was dropped from the row. Two of the three
  numbers are not something we counted, so neither can be cited until its
  source is written down._

- [ ] **No scholarship states how many essays or letters it needs, or where it
  is open to — so half the Plan view has nothing to stand on.** Built
  2026-10-26 (`/explore?kind=scholarship`, `lib/scholarships/plan.ts`).
  Measured on 1,951 open scholarships: known essay count **0%**, known
  recommendation-letter count **0%** (no column exists for either; 15 rows
  mention "essay" in prose, 2 mention letters), structured state/local scope
  **0%** (`locations` empty on every row, `eligibility` holds only `criteria`;
  18 rows carry residency wording in prose), and description text on **0**
  rows. Confirmed amount 17.4% (340), stated deadline 16.9% (330). Because
  effort is unknown everywhere, **"your next 3 moves" is always empty, and the
  Quick wins, No-essay and Local rows are always hidden** — the view says so
  with the counts rather than guessing. Only "Closing this week" and "Big
  swings" render. The map (Stage 3) is specified but not built: every dot
  would sit in its "effort unknown" lane. `effortInputsFor` in
  `lib/scholarships/effort.ts` is the one seam where counts get wired in once
  something stores them; the 390 direct-source rows (89% with an amount, 82%
  with a deadline) are where hand-entered or parsed counts would pay off first.
  "Almost eligible" is hidden too: no helper computes it.

- [x] **Signed out, the Plan view shows 10 scholarships but the List view
  shows 20.** _Fixed 2026-11-03: both follow the tier, not the session. Any
  viewer without full depth (signed out or Free) gets `FREE_RANKED_RESULTS`
  (20) ranked rows in the list and 20 distinct cards in the Funding Plan;
  Pro is uncapped in both. Signed-in Free was previously uncapped in the Plan._ The Plan cap (`SIGNED_OUT_CARD_CAP`) was specified for the Plan
  view only, and the List view keeps the existing free depth
  (`FREE_DAILY_RESULTS = 20`) — so a visitor who wants more than the locked
  plan can switch to List and see twice as many, titles and links included.
  Needs a call: either the cap is a Plan-view presentation choice (then fine
  as is), or it is meant to gate signed-out depth everywhere (then List should
  agree).

- [ ] **USAJobs is `periodic_check`, not `live_polled`.** Correct as written —
  it runs daily in `ingest-daily`. Moving the step to `ingest-fast` is what
  would earn the stronger "confirmed live" claim.
- [ ] **USAJobs pay is dropped entirely.** The API states a rate whose unit
  lives in a separate `RateIntervalCode`; writing 17 (dollars/hour) into the
  same `amount_min` that holds a $5,000 award would break the "min award"
  filter in both directions. Needs a rate-interval column first.

---

## 5. Discoverability

The cover letter builder shipped in `cbb92f5` and **its own owner did not know
it existed.** That is a product failure, not an oversight, and the same is true
of several other finished features. If you could not find it, no student will.

- [~] **Surface what is already built** from the feed, the tracker and the
  profile: cover letter builder, application packet, resume critique engine,
  keyword-gap view, deadline reminders. _Partly done: the completion panel on
  `/profile` now routes to `/resume` and the intake form with a reason attached
  to each, and the email panel below it names the reminders and the digest.
  The three open tools (github, linkedin, essay) are now surfaced on the feed
  itself via `ToolsTease` for signed-out visitors and carry labels + blurbs in
  the nav's "tools" menu — previously they were only findable by name. That
  metadata now lives in one place: `lib/tools.ts`, shared by the menu and the
  tease. The cover letter builder, the application packet and the keyword-gap
  view are still reachable only by opening a listing (the builder and packet
  are the "05 — cover letter" section and the "application packet" button there;
  the gap is the skills line on each feed and listing row)._
- [x] **The nav is over-full — fix this before the next page lands.** Seven links
  for an admin (github, linkedin, essay, tracker, resume, profile, admin), six
  for everyone else. `/essay` was added anyway this session rather than
  shipping a page nobody could find, which makes this the blocking item it was
  warned about. The three paste-in tools (github, linkedin, essay) share a
  shape and should collapse into one "tools" menu.
  _Fixed. The three tools now live under one "tools" disclosure
  (`src/components/chrome/ToolsMenu.tsx`) that opens signed-out like each tool
  it holds. Mouse and keyboard both work: ArrowDown opens and lands focus on
  the first item, arrows/Home/End cycle, Escape returns focus to the trigger,
  Tab leaving either end closes it, and any navigation (including the browser
  back button) closes it. Each item carries a one-line description, which is
  the first pass at the discoverability item above. The layout header now
  out-paints `main` (`body > header { z-index: 20 }`) so the panel can extend
  past the 72px bar. Nav is now five links for an admin (tools, tracker,
  resume, profile, admin), two for everyone else (tools, sign in).

---

## 5b. Pricing tiers & entitlement gating

- [x] **The production build still referenced the retired Edge tier.** The
  pricing model is now Free + Apply, but entitlement resolution and tests still
  accepted `edge`, which made `next build` fail in its TypeScript pass. Runtime
  gates and assertions now use the two-tier model; `npm run build` passes.

Built 2026-08-21. Three tiers — **Free ("See it")**, **Edge ($6.99/mo)**,
**Apply ($14.99/mo)** — with every entitlement defined in one place,
`src/lib/pricing/tiers.ts`. No billing provider was wired up; this is the
entitlement model and its enforcement only.

**Where the decisions live.** `tiers.ts` is pure (no `db` import) so it can be
imported from a client component and unit-tested without a connection — the
same split `admin/allowlist.ts` makes from `admin/auth.ts`. `entitlements.ts`
holds the one database read (`getUserTier`), `usage.ts` the run counters. No
component contains a `tier === "edge"` comparison or a price; they render
whatever `evaluateFeature` returns. 18 new tests, 644 total, all passing.

**The two gating patterns, as the roadmap defines them.** Discovery/scoring is
full access at lower fidelity — free sees a bucketed *Strong / Good / Low Fit*
label via `presentFit`, computed in the RSC so the number is genuinely absent
from the HTML. Generation tools are full fidelity at capped quantity — resume
critique 1, cover letter 1, GitHub 1, LinkedIn 1, tracker 5.

- [x] **The paywall stripped the `N of M` confidence marker, which is a
  doctrine violation.** Caught by running the feed, not by a test: signed out,
  fifty consecutive rows read a confident "Strong Fit" with nothing saying what
  it rested on — while `FitResult`'s own contract says the marker "must be shown
  wherever the score is", because an unknown dimension is dropped rather than
  scored as a miss. Bucketing may lower the *fidelity* of a score; it may not
  quietly remove the thing that stops the score overstating itself. Fixed —
  `presentFit` carries `known`/`total` through the bucketed branch and
  `ScoreBadge` renders it. Verified live: all 50 rows now show `2/3`. Pinned by
  a test.
- [x] **`/compare` printed the exact fit score, bypassing the paywall
  entirely.** It builds its fit row as a plain string rather than through
  `ScoreBadge`, so the badge-level gate missed it completely. Found by grepping
  `fit.score` across the codebase *after* the feed and listing gates were
  already working — worth remembering as the general shape: gating a component
  does not gate a second surface that formats the same value by hand. Fixed —
  `buildComparison` takes a tier and routes through `presentFit`, and marks **no
  winner** on a bucketed tier, since declaring one would rank two postings on a
  number the viewer is not being shown.
- [x] **`consumeUsage` blocked the very first allowed use.** It returned the
  quota as it stood *after* charging the unit, so on a limit of 1 the first
  resume critique came back `usable: false` having already spent it — free tier
  would have meant zero runs, not one. Found by running it against the live
  database; the unit tests had only ever called `evaluateFeature` directly.
  Fixed: `usable` answers "may THIS call proceed".

### Session 2 — free-tier limiting, pricing discoverability, timing rewrite

- [x] **The timing score had four distinct values across 3,788 rows, 97.5% of
  them on 53 or 54.** Reported as "the timing is kind of just like the same
  three numbers". Measured before touching anything, and the cause was
  structural rather than a tuning problem: the score hung entirely on
  `firstSeenAt` — a fact about *our ingest* — and this corpus was bulk-ingested
  across three days, so the one variable it rested on barely varied. Two
  genuinely discriminating facts were being discarded at the same time:
  **`postedAt` is present on 50.4% of open rows and was ignored outright**, and
  a stated deadline only counted inside 72 hours, so of the 288 rows carrying a
  real deadline exactly **2** benefited — a scholarship closing in three weeks
  scored the same as one closing in three years.
  _Rewritten to take the **stronger** of two continuous pressures (deadline
  proximity, posting freshness) rather than an average — averaging would report
  a comfortable middle for something closing in 48 hours — then damp by how
  recently we re-confirmed the listing. Both curves are logarithmic, because
  day 2 vs day 9 changes what someone does tonight and day 200 vs day 207 does
  not. **Measured after: 4 distinct values → 50, largest bucket 49.8% → 42.8%.**
  The remaining 42.8% cluster is honest — those rows genuinely have identical
  evidence (no posted date, no deadline, same ingest day) and now say so via a
  confidence marker._
- [x] **`postedAt` cannot be trusted flat, and the corpus says exactly why.**
  A still-open "User Interface Designer (Entry level)" carries **2012-02-29**;
  Lever's rows average 588 days old; 304 open rows claim to be over a year old.
  Employers reuse requisitions, so an ancient date means the req id is old, not
  that the vacancy is fourteen years old. _Handled with a plausibility bound
  (`POSTED_PLAUSIBLE_DAYS = 365`): inside it the employer's date is believed and
  preferred over `firstSeenAt`; outside it the field is treated as **unknown,
  not as evidence of staleness** — the Fit Score's own "unknown is dropped,
  never scored as a miss" rule. The corpus supports believing it inside the
  bound: `postedAt` is never in the future and never later than `firstSeenAt`
  on any of the 1,909 rows carrying one._
- [x] **"new today" was claiming something we never observed.** The label came
  off `firstSeenAt`, so on a bulk-ingested corpus it marked 2,080
  simultaneously-imported rows as new on the same day. _Now the label says
  "posted today" only when it rests on a believable employer date, and "found
  today" otherwise — the same rule the saved-search alerts already follow,
  where new means new *to us* and the email says so. The feed's accent is
  reserved for labels a student can act on; "found today" is a fact about our
  crawler and is deliberately not accented._
- [x] **A deadline earlier today was being scored as passed.** Elapsed-time
  arithmetic meant a scholarship stated as "deadline: August 12" went to
  score 0 at 00:01 on the 12th — buried on the one day it was most urgent.
  _Now counts whole UTC calendar days, the same correction the deadline
  reminders needed. Caught by a pre-existing test that encoded the old
  assumption._
- [x] **Timing never explained itself.** Every other score here reports its
  reasons and an `N of M` marker; timing reported a bare number. _It now
  returns `reasons` and `knownSignals`/`totalSignals`, the badge shows the
  fraction, and the listing page has a "why this timing" disclosure. Live
  distribution: 1,938 rows at 1/3, 1,839 at 2/3, 11 at 3/3. **The first cut of
  this was wrong** — it counted a *stale* verification as an *unknown* one and
  reported 1-of-3 on 3,777 of 3,788 rows, which is a constant rather than a
  marker._
- [x] **Each row now shows verified / posted / closes dates.** Asked for
  directly. `describeTiming` builds all three, calendar-relative
  ("today"/"yesterday"/"Aug 14"), and each is attributed to whoever actually
  stated it: `verified` is our claim and keeps the freshness-tier distinction
  (only sub-hour ATS polling says "confirmed live"), `posted` is the employer's
  and is **omitted entirely** rather than guessed when we hold no believable
  date, `closes` is the source's deadline with a countdown beside the date.
  Computed in `buildFeedItem` rather than in the component, because React's
  purity rule rejects `Date.now()` in render and one `now` per request means a
  long feed cannot straddle midnight and report two different "today"s.
- [x] **Free tier is now limited to its 20 highest-ranked matches.** Asked for
  as "the results need to be limited… updated results every single day".
  _Chosen as a **depth** cap rather than a per-listing view counter, and that
  is the load-bearing decision: a view counter needs a row written every time a
  listing is opened, punishes exploring, and would create the first
  behavioural log of what a named student looked at — exactly what the `events`
  table was designed never to be. The depth cap needs no new table and cannot
  be gamed by refreshing. It is genuinely daily without any date arithmetic,
  because the ranking reads timing, timing now moves every day, and
  `ingest-fast` adds rows every 20 minutes — so the UI says that rather than
  claiming a midnight reset we do not run. Searching, filtering and opening any
  listing stay unlimited on every tier._
- [x] **Capping the feed exposed the scholarship-vs-internship ranking bias,
  and needed the digest's answer.** Verified live and it is not marginal: for a
  **signed-out visitor the best internship in the whole corpus ranks #1749**,
  and a free feed of 20 would have contained **0 internships and 20
  scholarships**. `FEED_MIN_PER_KIND = 5` reserves slots per kind, the same
  mechanism the weekly digest uses for the same reason. Verified that rank
  order survives the promotion (positions 0–14 then 1749–1753, monotonic) and
  that the promoted rows are exactly that kind's best. **Worth knowing: a
  filled profile fixes the ranking on its own** — for a CS student with skills
  the best internship ranks #0 — so the bias bites hardest on first-time
  signed-out visitors, which is precisely the free tier's audience.
- [x] **Pricing had nowhere to be seen from.** _Now a nav item that earns its
  slot by carrying a fact rather than being a bare marketing link: signed in it
  names the plan you are actually on (the only place that says so), signed out
  it reads "pricing". One item either way, so the over-full-nav finding in §5
  is not undone. Also linked from the footer._
- [x] **"Not fully built" is now a first-class state, said before the plans
  rather than after.** Asked for directly. _A third `FeatureStatus`,
  `unverified`, sits between `live` and `coming_soon` — built and tested, but
  never driven end to end by a human. **The extension is the case that forced
  it**: 616 tests including source-level safety invariants, and FIXES.md §3
  records that nobody has loaded it into Chrome with a real session, while every
  ATS form actually read so far produced at least one bug that reading it was
  the only way to find. Selling that as finished would be false; refusing to run
  it would also be wrong. So it runs and says so — on the pricing page, in the
  upgrade wall, and in the tools menu blurb. `coming_soon` remains genuinely
  unusable on every tier including the one that pays for it. The pricing page
  lists both sets **above** the plan cards, because someone deciding whether to
  pay should meet the caveats while they are still deciding._

### Enforcement audit — server-enforced vs UI-only

Requested explicitly, and the honest answer is that most of it is real and two
things are not.

**Genuinely server-enforced** (a direct API/action call from a free account is
refused, not merely hidden):

| Gate | Where |
|---|---|
| Fit Score number, reasons, keyword gap | `presentFit` in the RSC — verified absent from served HTML |
| Cover letter cap | `generateCoverLetterAction`, counts `cover_letters` |
| Tracker cap | `setStatusAction`, counts `applications`; only blocks a *new* posting, never a status move |
| Saved-search creation | `saveSearchAction` |
| Saved-search alert sending | `alertCandidates` SQL — `plan in ('edge','apply')` |
| Weekly digest sending | `digestCandidates` SQL — same filter |
| Extension autofill | `/api/extension/packet` and `/api/extension/applied` both 403 |
| Resume critique cap | `/profile` RSC — findings are not computed at all when locked |
| Essay reviewer | `/essay` RSC — the component never mounts; verified 0 `<textarea>` served |
| GitHub audit cap | `/github` RSC, keyed on username |

**UI-only, or otherwise incomplete — these are the gaps:**

- [~] **The LinkedIn checker's cap is not enforceable, by construction.** _2026-11-03: the old metering also locked a Free user out on reload (it charged the first keystroke with no replay key). Replaced by a content-free "start a 72-hour session" grant per 30 days, checked server-side before the tool renders; the essay reviewer uses the same mechanism. Inside an open session nothing is metered and the server cannot tell one essay from the next — still true by construction, now stated on the pricing doc._
  Access to the tool is gated server-side (the component does not render for a
  free account that has used its run), but the *metering* is a client-fired
  Server Action, because the tool scores entirely in the browser and there is
  no per-run server call to hook. A free user who blocks that one action keeps
  unlimited runs. This is the direct cost of the privacy promise on that page —
  the alternative is sending pasted profile text to a server to count it, which
  CLAUDE.md's LinkedIn rule and the page's own banner both forbid. Recorded
  rather than "fixed" by breaking the stronger guarantee.
- [ ] **The GitHub audit is unmetered for signed-out visitors.** The page is
  deliberately open signed-out (everything it reads is public), so there is no
  account to attach a quota to. Metering by IP or fingerprint was rejected as
  its own privacy problem rather than attempted quietly. A determined free user
  signs out and keeps auditing.
- [ ] **Smart Resume's "no PDF on Free" is a browser-side lock (2026-11-15).**
  The conversion allowance is server-enforced (`withAllowance`, keyed on
  resume revision + listing). The PDF half is not: Free gets no print button,
  and a print stylesheet swaps the sheet for a notice (`.smart-print-locked`),
  but the converted resume is on screen, so a screenshot, copy-paste or
  devtools edit gets it out. Withholding the on-screen text would mean Free
  sees nothing, which is not what the owner asked for. A true export gate
  needs a server-rendered PDF, which the no-dependency rule has so far
  refused. Recorded rather than oversold.
- [x] **Quotas are lifetime, not monthly.** _Fixed 2026-11-03: every Free tool allowance renews 30 days after its period starts (`allowance.ts`), independent of Stripe; lifetime counts were not carried over (`docs/free-pro-plans.md` §4, §8)._ There is no billing cycle to reset
  against — no subscription, no renewal timestamp — so "1 free run" currently
  means "1 ever". Enforcing a monthly cap this codebase cannot observe would be
  inventing a number. Reset on the renewal date once a provider supplies one.
- [x] **`consumeUsage` is read-then-write, not atomic.** _Fixed 2026-11-03: `consumeUsage` is gone. Allowance reservations and tracker capacity checks run in a transaction under a per-user advisory lock; failed work releases its reservation._ Two simultaneous
  requests at a free user's last unit could both succeed. Accepted: the cost of
  losing that race is one extra free run, not a security boundary. Worth the
  stricter single-statement `UPDATE ... WHERE count < limit` once real money is
  behind it.
- [x] **Deleting a cover letter frees its slot.** _Fixed 2026-11-03: usage is a `feature_grants` row keyed on the posting, separate from the editable `cover_letters` row. Deleting a draft frees nothing; re-drafting the same posting is a free replay._ The cap counts rows in
  `cover_letters` rather than a monotonic counter, so a free user can delete and
  re-draft indefinitely. Deliberate — counting drafts in a second table would be
  the driftable duplicate the schema comment warns against — but it does mean
  the cap is "1 stored draft", not "1 draft ever".
- [~] **Nothing ever sets `profiles.plan` to anything but `free`.** _Stale as of 2026-11-03: a signed Stripe webhook sets it behind `MARKET_READY_BILLING`. It now grants Pro only on a paid checkout session and re-reads subscriptions so out-of-order events cannot re-grant after cancellation. Still never exercised with a real payment; see the $20 price entry at the top._ No Stripe,
  no checkout, no webhook — out of scope by instruction. The column and
  `plan_updated_at` are the seam; `/pricing`'s upgrade buttons are visibly inert
  and say so. **All 10 live profiles are on `free`**, so every paid path above is
  currently unreachable in production and was verified by temporarily flipping
  one profile's plan and restoring it.
- [~] **Student pricing is a 50% Pro preview until billing and student verification are connected.** Added 2026-10-26. _Updated: replaced domain/cookie eligibility with server-owned Supabase claims, salted expiring email codes, and university SSO current-student checks. School emails and university identities are unique across accounts and retained as hashes after deletion. Pricing reads verified, unexpired enrollment; a working school inbox alone is pending. Two onboarding plan cards show the regular and discounted price with a prominent Free button. Live university connections, sender setup, and discount-aware checkout/redemption integration remain. New goal cards for merit aid, hidden aid, research/summer programs, the almost-eligible unlocker, and AI reply monitoring remain labeled coming soon._
- [ ] **Six features are `status: "coming_soon"` — gated *and* disabled on
  every tier including the one that pays for them.** The five named as reserved
  (scholarship autofill, answer bank, one-click reapply, submission
  confirmation, semester recap) plus **Smart Resume**, which CLAUDE.md forbids
  inventing the structure for. _Was seven: **priority freshest listings** was
  the other one ("no ranking boost exists in `rankingScore` to gate") and is now
  built and `live` — see Session 4 above._ A test asserts
  no `coming_soon` feature is usable on any tier, so the Apply tier can never
  advertise a working control for something unbuilt.
  _**2026-11-15: five now.** Smart Resume is built and `live` (with a separate
  `smart_resume_pdf` entry, Pro only); the remaining `coming_soon` set is
  deadline triage, answer bank, one-click reapply and semester recap, plus
  scholarship autofill, which is `unverified` rather than unbuilt._
- [ ] **Migration `0017_pricing_tiers` was hand-written.** `drizzle-kit
  generate` needs an interactive TTY this environment does not have — the same
  limitation `0015` and `0016` hit. No columns are renamed or dropped, so there
  was nothing for its prompt to disambiguate. RLS hand-appended to
  `feature_usage` per the standing rule; applied and verified live (RLS on, one
  SELECT-own policy, both `profiles` columns present).

### Session 5 — the extension stops being an ATS-only feature

Asked for as "make sure it works for every single scholarship and internship".
Three structural caps stood in the way, none of them in the matcher — which was
already generic and contains no ATS name at all. Each is now removed or
measured.

- [x] **Embedding was a four-host hardcoded list; it is now an observation.**
  `FRAMEABLE_ATS_HOSTS` could cover four ATS families and **0 of the ~300
  distinct scholarship hosts**, which are roughly one row per host and could
  never fit in a list anyone maintains — and it silently excluded every source
  added later. `postings.frame_allow_strikes` / `frame_checked_at` (migration
  `0018`, applied and verified live) now record whether a page's own headers
  permit framing, read off **the response the link checker was already
  fetching, at zero extra requests**.
  _`lib/apply/frame-headers.ts` is pure and holds the whole matrix: any
  `X-Frame-Options` refuses (including `ALLOW-FROM`, which no current browser
  honours, so believing it would produce the blank rectangle this exists to
  prevent); `frame-ancestors` permits only a literal `*`; either header
  refusing is enough, so the strictest reading is both the safe one and the
  simple one. **Two consecutive `allow` observations before we embed, and a
  single refusal withdraws it immediately** — deliberately asymmetric, because
  a wrong "deny" costs one browser tab and a wrong "allow" shows a blank box at
  the moment someone was applying. `unknown` neither advances nor resets, the
  same rule `linkcheck.applyCheck` follows for a 403._

  _**Measured live, twice over, on 40 rows of each kind: 23/40 scholarships
  (58%) are now embeddable** — rows that previously had no option but a new
  tab. Internships 15/40, which is lower for a real reason: SmartRecruiters and
  Ashby genuinely refuse. **Verified end-to-end in a browser**: the wizard on a
  real scholarship (`creative-biolabs.com`) reached the hand-off step with the
  sponsor's own page rendered inside the Arc modal, host banner above it,
  escape hatch beside it, and "fill this form" correctly **disabled** because
  no extension is loaded in that browser._

  _**Withholding still outranks the observation.** Lever measured two clean
  `allow` readings and still reports `withheld`, because its captcha was never
  seen minting a token in a frame and no response header describes that. The
  three Lever rows in the sample came back `withheld`, not `embedded`, which is
  the intended precedence._
- [x] **The manifest's seven hosts capped autofill at the four ATS families.**
  That is 1,885 of 1,909 open internships and **zero scholarships**. Fixed with
  `optional_host_permissions` plus a per-site grant, not with `<all_urls>`.
  _Nothing broad is granted at install — Chrome shows none of it — and the
  student is prompted for **one origin, at the moment they apply on that site**,
  after which it is remembered forever. The four ATS families are declared and
  never reach this path, so the common case gains no friction at all; it is the
  ~300 one-row scholarship hosts that cost one click, once, ever._

  _**The prompt has to come from the popup**, and that is a Chrome constraint
  rather than a choice: `permissions.request` must run inside a user gesture in
  an extension surface, a content script cannot call it at all, and forwarding
  a click from a web page through the service worker loses the gesture. So the
  one place the toolbar is still needed is the first apply on a brand-new site._

  _**The safety invariant was replaced, not weakened.** The old test asserted no
  host pattern was broad; that still holds for install-time `host_permissions`
  and the content-script matches. A new test asserts the extension source never
  passes a wildcard or `<all_urls>` **inside an `origins:` array** — because a
  broad optional permission makes it possible to obtain blanket access in one
  click, and only this stops it. Every request is built from a real URL through
  the shared `originPatternForUrl`, compiled into `extension/vendor/` so the
  popup and the service worker cannot drift. The first cut of that test forbade
  the literal string `<all_urls>` anywhere and failed on popup.js's own comment
  explaining why it is not used — a test that forbids naming the thing you are
  avoiding makes the code less clear, not safer._
- [x] **Submission detection, so the loop actually closes.** `lib/apply/
  submitted.ts`, per platform as CLAUDE.md requires, Greenhouse first. The
  content script watches from **inside** the frame — Instela's own JavaScript
  cannot read a cross-origin document, so nothing else can see the employer's
  confirmation — and posts `INSTELA_EMBED_SUBMITTED` back, which advances the
  wizard.
  _**It never submits anything; it observes.** The student presses the
  employer's own button and this notices afterwards. The no-`.click()`
  invariant is untouched and still asserted. **An unrecognised platform returns
  `unknown`, never a guess**, because reporting a submission that did not
  happen makes a student stop tracking a live application — strictly worse than
  reporting nothing. Tests pin the phrases that must NOT fire: the privacy
  boilerplate under every Greenhouse form, and "Submit application" on the
  unsubmitted page. The observer starts only after a fill, so it never runs on
  a page someone is merely browsing._
- [~] **Framing observations are ~10% populated, and the shape of the answer is
  already decided.** Measured against the live corpus 2026-08-26 — 4,368 of
  4,765 open rows have never been observed, so these are a sample, but two of
  them are unanimous and therefore settled:

  | source | open | embeddable | refused | unobserved |
  |---|---|---|---|---|
  | scholarships/other | 1,879 | 65 | 22 | 1,790 |
  | smartrecruiters | 1,382 | **0** | **186** | 1,196 |
  | greenhouse | 889 | 118 | 6 | 763 |
  | ashby | 364 | **0** | **13** | 351 |
  | lever | 261 | 14 | 0 | 247 |

  _**SmartRecruiters refused 186 of 186 and Ashby 13 of 13.** That is not a
  sampling artifact, it is `X-Frame-Options: SAMEORIGIN` and `DENY` — a policy
  set per-host, so n=186 unanimous settles all 1,382. Together those two are
  **1,746 open rows, 37% of the corpus, structurally un-embeddable**, and
  SmartRecruiters is the single largest internship source we have. Greenhouse
  is the mirror image at 118 of 124 allowed. **The realistic ceiling for
  "never leave the site" is therefore ~28% of open rows today** — Greenhouse
  plus the ~75% of genuinely-formed scholarships that permit framing — rising
  to ~40% only if Lever's captcha is proven AND scholarship apply URLs are
  re-ingested to point at sponsors instead of aggregators._

- [ ] **Framing observations will take ~13 days to populate on the current
  schedule.** `check-links` runs twice daily at 300 rows, framing rides along
  with it, and two consecutive observations are needed — so 3,788 rows is about
  6 days a pass. Until a row has been seen twice it falls back to the old
  four-host answer, which is its own tab: no regression, just not yet the
  improvement. Accelerate with `npm run check:links -- --limit 2000` twice if
  it matters sooner.
- [x] **1,559 scholarships can never be autofilled — and the fix this entry
  recommended turns out to be impossible.** They point at scholarships.com *listing* pages, which carry no
  application form at all — they link out to the sponsor. The addressable
  scholarship set is ~320 rows across ~302 hosts. "Works for every scholarship"
  therefore caps at ~320 no matter what is built, and the honest fix is
  ingesting the sponsor's own apply URL rather than the aggregator's listing
  URL. Worth doing; not attempted here.

  _**Attempted 2026-08-26, and there is no route.** Checked all three before
  writing any code. (1) Parse's **listing** endpoint returns name/slug/url
  only. (2) Parse's **detail** endpoint does not carry it either —
  `parse.ts:183` records that "the directory never exposes a sponsor on the
  listing or detail endpoints", so the 1,559 credits this would cost against a
  200/month budget would buy nothing. (3) Scraping scholarships.com directly is
  WAF-blocked (the two 403s in the first link-check run) and was ruled out on
  terms before the source was ever added. And nothing is cached to mine:
  **all 1,559 rows store `raw = null`**, only the listing URL. These rows are
  permanently a title and a dead-end link._

  _**So the fillable set grows from the other end — new direct sources — not
  by repairing these.** First one landed the same day: see the IUP entry
  below. The 1,559 stay for discovery value (a student may still find a real
  award through them) but they should never be counted as addressable, and
  the apply wizard should not offer autofill on them._

- [x] **A direct scholarship source that is autofillable by construction —
  IUP.** `lib/scholarships/iup.ts`, 30 open rows, **30 distinct sponsor hosts,
  every one linking to the awarding organisation's own application** rather
  than to an aggregator's index page. Density landed at 67% amount / 70%
  deadline, against scholarships.com's 0% / 0%.

  _`robots.txt` was read before any code, per the standing rule: IUP blocks
  only CMS/admin/login/search paths and ends `Allow: /`; nothing under
  `/financialaid/` is restricted. Four bugs came out of reading the live page
  rather than trusting the markup, each now pinned by a test: **the final
  `<h2>` runs to end-of-document**, so the last scholarship's description
  absorbed IUP's street address and switchboard number and `parseAmount` was
  reading a postal code; **"Applications open in May 2026" is not a deadline**
  and would have published a date wrong in the most misleading direction;
  **not every `<h2>` is a scholarship** (the page opens with "First, File Your
  FAFSA" and carries a 23-link directory of community foundations); and **a
  heading repeats**, which would have produced two rows that close each other
  on alternating runs. 15 tests, 729 total._

  _**Also fixed one of my own:** the measurement harness reported "0 rows carry
  an amount" because an unquoted bash heredoc ate the `$` in the regex. The
  real figure was 67%. Worth recording because it nearly caused the source to
  be rejected as too thin._

- [ ] **More direct scholarship sources — the search is the expensive part.**
  IUP took one afternoon to build and ten minutes to parse; **finding it took
  longer than both**. Most university "outside scholarships" pages are lists of
  *search engines* (Fastweb, finaid.org) rather than lists of awards — UGA,
  Columbia, McDaniel, Wheaton and St. Edward's were all checked and all are
  that shape. Iowa State has a genuine 5-column database (`Name, NumAward,
  AmtAward, Deadline, Description`) behind an explicitly robots-allowed
  `admin-ajax.php` endpoint, but **it has no URL column**, so its rows would
  carry facts and no destination — good for the corpus, useless for autofill.
  The qualifying shape is: server-rendered, one heading per award, and an
  outbound link to the sponsor. Roadmap Phase 01 wants 10–15 sources; 5 are
  wired.

- [ ] **The 1,559 aggregator rows are still presented as if they were
  applications.** They render an "apply ↗" link that opens an index page, and
  the apply wizard will offer to autofill a page with no form on it. A product
  whose stated doctrine is naming things after what was observed should mark
  these "listing only — opens Scholarships.com". Not done: it is a UI change
  across the feed row, the listing page and the wizard, and it was not what
  this session was asked for.
- [ ] **Still zero observations in real Chrome.** 692 tests now, and the
  extension has never been loaded. Everything above is reasoned and
  server-verified; `setNativeValue` satisfying React's change tracking on a
  live form, the per-site grant prompt, and the Greenhouse confirmation
  actually firing are all unwatched. This remains the single highest-value hour
  available and nothing else should be built on top of it first.

### Session 4 — timing-weighted ranking, and what measuring it actually found

- [x] **`priority_freshest_listings` is built and is no longer `coming_soon`.**
  Asked for as "the more tiered up in the plan you go the better timing
  scholarships should be there". `TIMING_PRIORITY_POINTS` (free 0 · Edge 10 ·
  Apply 20) in `tiers.ts`, applied in `feed.ts`'s ranking and threaded through
  the digest and the saved-search alerts so all three rank the same way for the
  same subscriber. `rankingTiming` is new in `score/timing.ts` — the same
  confidence shrink `rankingScore` applies to fit, toward the same
  `NEUTRAL_PRIOR`, because two scales pulling toward two different neutrals do
  not add up to anything.
- [x] **A blend was the wrong shape, and the corpus said so before it shipped.**
  The first cut was `fit × (1−w) + timing × w`. Swept over six weights against
  all 3,788 live rows: from w=0.2 to w=0.5 it moved 2–3 rows of the top 20 and
  barely shifted mean timing, and the setting where it finally bit (w=0.7)
  dropped the top 20's mean fit from 98.7 to 83.7 with a **minimum of 22**. A
  blend cannot buy timing without spending fit, and a posting closing tomorrow
  that does not match you is not a recommendation, it is a countdown. Replaced
  with a **bounded bonus centred on the neutral prior** — an urgent row gains at
  most N points, an average one moves not at all — so timing reorders
  comparable matches and cannot promote a worse-fitting one. Verified: at 20
  points the CS top 20 keeps mean fit 98.4 and minimum fit 84, unchanged.
- [ ] **The ranking boost saturates at ~5 points, and the reason is the
  finding.** Measured at 0/5/10/15/20/30/50 points: **identical from 5 upward.**
  Timing was already the tiebreaker in `rank()`, and the top of the fit ranking
  is one large tie group — so *the part of the free feed anyone actually reads
  is already ordered by timing*, and a monotonic bonus cannot reorder what is
  already in that order. All it can do is pull a lower-fit row across a fit gap,
  which is exactly the trade the bound refuses. **What it does buy, top 20:**
  signed-out goes from 10 to 13 rows carrying a real stated deadline; a filled
  CS profile from 1 to 2; the worst timing score in that CS top 20 rises 29 →
  49. Real, and modest. **Making it bigger requires making free's ranking
  worse** — dropping timing as free's tiebreaker — which is a product decision,
  not a tuning one. Left as is pending that call.
- [ ] **The depth cap, not the boost, is what actually gates well-timed
  listings — and it already works.** Measured on the live corpus: 62 open rows
  close within 30 days. For a filled CS profile **0 of them are in free's top
  20**, 3 are in a paid top 50, and the best-ranked urgent row sits at **rank
  39** — below the free cap of 20. Signed out it is 3 of 20 versus 8 of 50. So
  "paid students see the listings still worth acting on" is already true through
  `FREE_DAILY_RESULTS`, and the ranking boost is a small refinement on top of
  it rather than the mechanism. Worth saying on the pricing page in those terms.
  **The cheaper honest alternative to a bigger boost is a gated sort control**
  ("best match / closing soonest / newest", the latter two paid) — a thing a
  student can see working, rather than a hidden weight they must take on trust.
  Not built; needs a decision.

### Session 3 — DEV_TIER, and the three call sites that bypassed the gate

- [x] **There was no way to see a paid surface on a development machine.**
  Asked for directly ("add a DEV mode so i can have full access"). Auth is
  magic-link only and **nothing sets `profiles.plan` off `free`**, so Edge and
  Apply were unreachable locally — which is how a paid surface joins the
  already-too-long list in §3. `DEV_TIER=free|edge|apply` in `.env` now forces
  the tier for every request.
  _Implemented in `lib/pricing/dev-tier.ts` (pure, 6 tests) and read in exactly
  one place — `getUserTier`, the single chokepoint every gate resolves through.
  **Two conditions, and the second is the load-bearing one:** the variable must
  name a real tier **and** `NODE_ENV` must not be `production`. That is not
  belt-and-braces. The realistic way a dev flag opens a live paywall is not a
  code bug, it is a whole local `.env` pasted into Vercel's environment editor —
  refusing the variable outright in a production build makes that paste inert.
  A test asserts every tier value resolves to `null` under `NODE_ENV=production`.
  **The stated cost:** `npm run build && npm start` sets `NODE_ENV=production`,
  so dev mode does not apply to a local production build. `npm run dev` is
  where the paid surfaces are visible._

  _**It says so on screen**, which is the point that matters more than the
  feature: the nav renders a filled `dev · apply` chip and `/pricing` replaces
  "you are on Apply" with a sentence naming the env var. Without that, every
  local check of "what does a free visitor actually see" — the exact question
  the last two sessions were built to answer — would silently be wrong, and a
  screenshot taken with it on would not be a picture of the product._

  _**It does not unlock `coming_soon`** (`evaluateFeature` refuses those before
  it looks at the tier, so this holds for free, and a test pins it) **and it
  does not grant `/admin`** — that boundary has its own written rule against
  exactly this shortcut in `admin/allowlist.ts`, and `ADMIN_EMAILS` plus a real
  session is still the only way in._
- [x] **Three call sites resolved the tier themselves instead of calling
  `getUserTier`, and dev mode was how that surfaced.** `app/page.tsx`,
  `app/github/page.tsx` and `app/linkedin/page.tsx` each wrote
  `user ? await getUserTier(user.id) : "free"` — which reads as exactly
  equivalent, since that is what the function returns for a missing id, but is
  a second definition of how a tier is decided. **Observed live:** with
  `DEV_TIER=apply` the nav correctly read `dev · apply` while the feed beside
  it still served 20 rows and 40 bucketed "Strong Fit" labels. The same shape
  as the remote-only filter bug — two parsers over one input, agreeing until
  they didn't. Fixed by passing `user?.id` through the one function on both
  branches. Verified after: 50 rows, 0 bucketed labels, real numbers, "showing
  50 of 3,788 ranked matches"; flipping to `DEV_TIER=free` returns 20 rows and
  40 buckets; a typo (`DEV_TIER=paid`) is inert, prints a named warning, and
  shows no chip.
- [x] **An unlimited tier no longer burns a usage counter.** `consumeUsage`
  wrote a `feature_usage` row whenever the call was allowed, including when the
  tier was unlimited. Those counters are **lifetime** with no billing cycle to
  reset against, so a row written while the viewer happened to be unlimited
  never goes away: anyone browsing with `DEV_TIER` set — or an Edge subscriber
  who later lapsed — would find the one free run they never actually used
  already spent. It now returns early on an unlimited tier and writes nothing.
- [x] **The dev chip was a `<span>` that led nowhere, and read "dev · apply".**
  Reported directly. Two separate faults. It was a marker with no destination,
  so there was no way to switch tier or turn it off without editing `.env` and
  waiting for a reload. And **"apply" is the tier's name** (the three are
  See it / Edge / Apply) — lowercase, beside a row of nav links, it reads as a
  verb, i.e. as a button that submits an application. It is now a link to
  `/dev` reading `dev mode · Apply plan`; the word "plan" is what stops the
  misreading, and the label was never going to be fixed by shortening it.
- [x] **Dev mode now unlocks with a password at `/dev`, not only an env var.**
  `DEV_PASSWORD` in `.env` (fails closed when unset — no password, no unlock,
  and the page says so rather than accepting attempts against a secret that
  does not exist). The page takes the password and a tier, and afterwards
  offers a tier switcher and a turn-off.
  _**A signed cookie, not a plain one.** `instela_dev_tier` carries the tier plus
  an HMAC of it keyed on the password itself — stored plain,
  `instela_dev_tier=apply` would be a paywall anyone edits past in devtools, which
  would make the password decorative. Keying on the password rather than a
  separate signing secret means **rotating the password revokes every cookie
  already issued**, which is the cheapest possible revocation. Password
  comparison is `timingSafeEqual` over two sha256 digests, so neither length
  nor an early mismatch is observable through timing, and one message is
  returned for every failure. `httpOnly` — it is a privilege marker and no
  client code has a reason to read it. **`switchTierAction` re-checks that the
  caller is already unlocked**, because a Server Action is a public POST
  endpoint and the page rendering the button is not a gate — the same rule
  every `/admin` action follows._

  _**Unlike `DEV_TIER`, the password path is allowed to work in a production
  build**, and the distinction is the point: `DEV_TIER` grants the tier to
  every request with no secret at all, so it is refused outright when
  `NODE_ENV=production`; a password grants nothing to someone who does not know
  it. The nav chip only renders when `DEV_PASSWORD` is configured, so a normal
  deployment shows no "dev login" link to invite attempts._

  _Verified live in a real browser: wrong password refused with no cookie set;
  correct password → 50 rows, 0 bucketed labels, "showing 50 of 3,788 ranked
  matches", nav reading `dev mode · Apply plan`; switch to Edge and turn-off
  both update the nav and the feed together. **Forgery tested by hand over
  curl** — `apply`, `apply.deadbeef`, an empty value, and (the real attack)
  `free`'s valid signature pasted in front of `apply` all fall back to 20 rows
  and 40 buckets, while the correctly-signed cookie gives 50 and 0._
- [ ] **`/dev` has no rate limiting and one shared static password.** Nothing
  slows down guessing, and there is no lockout, no attempt log and no second
  factor. Accepted for what this grants — a pricing tier on a product with no
  billing wired up, worth exactly the revenue that does not exist yet — and
  deliberately **not** the shape used for `/admin`, which can take listings
  down and read every report and is still `ADMIN_EMAILS` plus a real Supabase
  session. Revisit if `DEV_PASSWORD` is ever set on a deployment that matters,
  and prefer not setting it there at all.
- [ ] **`DEV_TIER` and `DEV_PASSWORD` are a deliberate hole in the enforcement
  audit above, and belong in it.** Every "genuinely server-enforced" row in that table resolves
  its tier through `getUserTier`, so all of them are overridden at once when
  dev mode is on. That is the intended behaviour and the reason it is one
  function rather than twenty, but it means the audit's guarantees read
  "…unless dev mode is unlocked for this browser". Nothing to fix; listed so
  the table is not read as unconditional.

---

### Session 6 - search that ranks, and two plans instead of three

- [x] **Search filtered but never ranked, so the top hit was routinely
  irrelevant.** Reported as "the search engine needs to be much better".
  Measured against the live corpus first: **"engineering" returned 396 rows led
  by "National Garden Clubs Inc. Scholarship"**, and "nursing" returned 15 led
  by "Reno Rodeo Foundation Scholarship". Both genuinely contain the term - the
  garden club's eligibility prose mentions engineering - so **the filter was
  right and the ordering was the entire bug**: `getFeed` pushed an
  AND-of-substrings into SQL and then sorted the survivors by *fit score*, so
  the query decided membership and had no say at all in position.

  _Fixed with `score/relevance.ts` plus a comparator that puts relevance first
  whenever the student typed something. Since every row reaching the ranker
  already contains every term, relevance cannot be about *whether* it matched -
  it scores **where**: title beats sponsor beats eligibility, a whole word
  beats a substring inside a longer one (the boundary lesson `law`
  matching "Delaware" already taught this project), leading the title beats
  appearing later in it, and the query as a contiguous phrase beats its words
  scattered._

  _**Relevance-first, not blended with fit**, because a blend still lets a
  high-fit near-miss outrank an exact title match - the same failure wearing a
  smaller number. Fit is the immediate tiebreaker instead, so among rows that
  match the query equally well the student still sees the ones that suit them
  first: the query decides what the list is about, the profile orders within
  it. Measured after - "engineering" to *Engineering Internship Program 2026*,
  "nursing" to *Mildred Nutting Nursing Scholarship*, "computer science" to
  *Computer Science Internship*, "STEM" to *STEM Teachers for America's
  Future*. Nine tests pin the behaviours including the two live regressions._
- [x] **Pricing collapsed from three tiers to two.** Free + **Apply at
  $5.99/mo**, replacing Edge ($6.99) and Apply ($14.99); the single paid plan
  takes everything both had, browser-extension autofill included. `tiers.ts`
  was already the one definition, so this was mechanical: the `edge` column
  came out of all 21 feature limit records and the paid plan kept the `apply`
  values. **The type system found every call site** - 10 of them - which is the
  argument for that file existing.

  _Two decisions worth keeping. **A legacy `edge` row in the database maps UP
  to Apply, not down to free** (`getUserTier`, with the digest and saved-search
  SQL agreeing): failing closed is right when it stops someone getting access
  they did not buy, and wrong when it would silently downgrade a subscriber.
  **`DEV_TIER=edge` does the opposite and is refused**, because that is a
  hand-edited env var naming a plan that does not exist, not an entitlement
  someone already held. And seven user-facing strings hardcoded "Edge" - an
  upgrade prompt naming a plan that no longer exists - now read
  `TIER_LABELS.apply`, which is what tiers.ts's own rule said all along._
- [x] **Free depth cut from 20 to 10.** Made honest by the search fix: twenty
  was chosen when a query could only filter, so depth was the only way a free
  user found anything specific. With results ordered by relevance, ten
  well-matched rows beat twenty mediocre ones.
- [x] **Search still has no typo tolerance and cannot see structured facts.**
  Measured: `"software enginer"` returns **0 rows** and `"$5000"` returns 0
  despite `amount_min`/`amount_max` being columns. Both belong in the SQL
  filter, not the ranker - a ranker scoring on a different notion of "match"
  than the filter would order rows by a rule the result set was never selected
  under. Trigram (`pg_trgm`) is the route for the first; the second is parsing
  an amount out of the query and applying it as a range. Also worth knowing why
  search sees so little: **only 59 of 1,879 open scholarships carry any
  eligibility text and 0 carry a description**, so search is effectively
  title-and-sponsor only. That is an ingestion gap, not a search one.

  _**FIXED 2026-09-03**, and the honest scope is: structured facts yes, typo
  tolerance only partly and by a side effect rather than by design. Measured
  first on **25 queries written before the implementation** — misspellings,
  abbreviations, plurals, amounts, hyphens — kept as `npm run search:quality`
  so the list cannot be quietly reselected to the ones that pass. **Six of the
  25 returned nothing at all; now none do.**_

  _**What was actually wrong was the filter, not the ranker.** The ranker added
  last session can only reorder what the filter admitted, so no amount of
  scoring rescues a query that returned zero rows. `lib/search/query.ts` is
  the layer that turns typed text into something the filter and the ranker can
  both read, and it does three separable jobs: lift out facts we hold in
  columns (amount, kind, remote), normalise what is left (so
  "first-generation" and "first generation" stop being two queries), and expand
  each remaining word into what would also count — an abbreviation's expansion,
  a stem covering the inflections. The literal stays first and
  `relevanceScore` privileges it, so widening the net does not scramble the
  order._

  | query | before | after | top hit now |
  |---|---|---|---|
  | `software enginer` | **0** | 1,056 | Software Engineering Intern |
  | `compsci` | **0** | 704 | Computer Science Internship Summer 2027 |
  | `$5000` | **0** | 12 | Daughters of Cincinnati Scholarship |
  | `scholarships over $10000` | **0** | 5 | Daughters of Cincinnati Scholarship |
  | `business administration` | **0** | 201 | Business Support and Finance Internships |
  | `psychology` | 3 | 62 | Future Counselors of America Scholarship |
  | `teaching` | 1 | 63 | STEM Teachers for America's Future |
  | `nurse` | 2 | 14 | NURSE Corps Scholarship Program |
  | `first-generation` | 2 | 240 | First Generation College Student Scholarship |
  | `art` | 212 (polluted) | 469 | Art Product Development Intern |

  _**`descriptionText` is now searched, reversing an earlier decision, and the
  measurement is the reason.** It was excluded because "python appears in the
  boilerplate of half our internship descriptions" — measured, that is **780 of
  3,252, so 24% rather than half**, and decisively the call **predates the
  relevance ranker**. The cost it was avoiding was a ranking cost, and the
  ranker now absorbs it: a row matched only in a description scores 0 on that
  term and sorts below every row matched somewhere visible, at no extra column,
  because relevance already treats "not found here" as 0. What the exclusion
  was costing is not marginal — **"business administration" returned 0 rows
  while 134 descriptions carried the phrase.** It stays out of `FEED_SELECT`,
  so none of that text is carried into memory or serialised._

  _**Matching moved from a bare substring to a word-start anchor**, which is
  the same class of bug as the taxonomy's unbounded `law` matching "Delaware",
  one layer down in the filter. Searching descriptions made it acute: "art"
  reached **2,961 rows, 57% of the corpus**, on Start, Smart, Heartland and
  Part-time. Anchoring at the *start of a word* rather than requiring a whole
  word is deliberate, because `feed-search.ts` promises "eng" finds
  "Engineering". Live: "art" 149 title matches → 36, while "eng" only falls
  1,053 → 1,043 and "nurs" holds at 13._

  _**`[[:<:]]`, not `m` or `y`, and this is worth knowing before anyone
  "tidies" it.** Both were tested against the live database through this driver
  and **both are silently wrong**: `m` behaves as a literal "m" (so
  `mart` matched "Smart Start" and `meng` matched nothing at all) and
  `y` matches nothing in any position. A pattern that quietly means
  something else is worse than one that errors._

  _**Typo tolerance is only partly closed and the mechanism is an accident, so
  do not read the table above as more than it says.** "software enginer" works
  because the stemmer cuts a trailing "er" and the resulting "engin" is a
  prefix of "engineering" — that catches trailing-letter errors and nothing
  else. **"engneering" or "nrsing" still return nothing.** `pg_trgm` is
  available on the instance but not installed, and remains the real route;
  whatever does it must present relaxed matches as relaxed, which is what the
  unused `ParsedQuery.relaxations` field is reserved for._

  _**A bug the new tests caught in my own code, which is the reason they exist
  in that shape.** `escapeRegex` shipped into the first live measurement
  returning the literal string `${c}` for every metacharacter — a heredoc had
  eaten the backslashes — so it escaped nothing at all. The test asserts each
  escaped term still matches itself rather than asserting a remembered output
  string, which is why it failed instead of enshrining the breakage. Verified
  after: `c++` returns 319 rows led by "Intern Software Engineers - C/C++",
  and a bare asterisk, a lone backslash, "a|b" and "100%" all return sensible
  results without throwing._

## 6. Deliberately not built — revisit only if asked

Recorded so they are not rediscovered as gaps. Each was a decision with a
reason, not an omission.

- [ ] **DOCX resume import and export.** Both refused for the same reason: a
  document-generation dependency. Print-to-PDF produces real selectable text so
  the ATS case is covered. Worth adding only if students actually ask.
- [ ] **Auto-submit applications.** Decided against 2026-08-14 — see the Phase
  05 roadmap line for the three reasons. The autofill half was built instead.
  _Re-asked 2026-08-19 ("I genuinely want it to be a one click application
  through our website… autofill your info and send an application"), and this
  time the answer is a measured constraint rather than a judgement.
  **Every destination in the corpus requires the employer's own credentials to
  submit programmatically**, verified that day against the live corpus:
  SmartRecruiters (1,056 open rows) needs OAuth with
  `candidate_applications_manage`; Greenhouse (537) needs Basic Auth with that
  employer's Job Board API key; Lever and Ashby (292) are the same shape;
  USAJobs (21) needs the applicant's own login.gov session; and the 1,882
  scholarship rows are ~311 bespoke sites of which 1,559 are scholarships.com
  listing pages carrying no form at all. Reading is public — `GET` on a
  SmartRecruiters posting answers 200 unauthenticated, which is how ingest
  works — but submitting is authenticated everywhere. There are also **zero
  `mailto:` apply links**, so there is no email-submission route either. So
  server-side one-click is not one feature, it is ~500 employer permissions.
  The owner chose the extension instead; see the entry below._
- [x] **Browser-extension autofill.** The route back in for the auto-apply
  request: fills the real Greenhouse/Lever/Workday form **in the student's own
  browser**, with them reviewing and clicking submit. Same time saved, human
  still on the attestations. First thing that would live outside this repo.
  _Built 2026-08-19, and **kept inside this repo** rather than outside it —
  the shared logic is the whole point. `extension/` is an MV3 Chrome extension;
  `npm run build:extension` compiles `lib/apply/autofill.ts` and
  `lib/apply/apply-url.ts` into `extension/vendor/` (gitignored) so the
  field-matching rules have one tested definition rather than a JavaScript
  reimplementation waiting to drift. Covers Greenhouse (US+EU), Lever, Ashby and
  SmartRecruiters — every ATS family in the corpus except USAJobs, whose
  login.gov session is the student's alone._

  _**Matching is signature-based, not per-ATS selector tables.** It reads each
  field's label, name, id, placeholder and `autocomplete` and decides what it is
  asking for; five tables would be five things to keep correct, and this
  degrades to "leave it alone" rather than to "fill it wrong". Verified against
  the corpus: `findPostingByUrl` resolved 16/16 real postings across all four
  ATS families and all four URL shapes a student's address bar actually shows
  (bare, `/apply`, `/application`, and with `?utm_*&gh_src=#app`), with a
  non-corpus URL correctly resolving to null._

  _**Running it over two live forms found four bugs no test would have.** On
  Greenhouse: the reCAPTCHA response textarea carries no label of its own, so
  the label search walked up the DOM, returned an unrelated "First Name\*", and
  the matcher offered to type the student's first name into the field holding
  the captcha token — which corrupts the submission rather than merely wasting a
  value. "Is your university able to provide an internship agreement?" matched
  `school` on the word "university", offering to answer a yes/no box with a
  school name. And "By clicking 'Yes' below, you agree to the following
  Application Consent" was not blocked, despite being exactly the kind of
  declaration the packet's attestation rule exists for. On Lever: it renders one
  link box per purpose, and a bare `url` rule claimed "Transcripts (if applying
  for Co-op/Internship) URL" and "Other URL" for the portfolio. Fixed with an
  infrastructure blocklist read from `name`/`id` (never the label, which is the
  untrustworthy part for these), a yes/no-question rule that declines any label
  opening with an auxiliary verb while deliberately still filling wh-questions
  like "What is your email address?", consent/agreement wording added to the
  attestation blocklist, and a link rule that requires a field to say what kind
  of link it wants. All four are pinned by tests naming the live form that
  produced them._

  _**The safety invariants are tested, not merely commented.**
  `extension-invariants.test.ts` reads the extension source and asserts there is
  no `.click()`, `.submit()` or `requestSubmit` anywhere in it — the line the
  whole design rests on — that linkedin.com appears nowhere in the manifest,
  that no host pattern is broad enough to read every page the student visits,
  and that the only two permissions declared are `activeTab` and `storage`. The
  attestation guarantee is doubled: the API never sends attestation *values* at
  all (labels only), and the blocklist would refuse them anyway, so two
  independent things would have to fail rather than one._

  _**Discoverability was handled at the same time**, per §5's own lesson: the
  extension is a `/extension` page and an entry in `lib/tools.ts`, so it appears
  in the nav's tools menu and the signed-out feed tease without adding a
  top-level nav link. The page leads with *why you still press submit*, because
  a student who does not understand the constraint reads this as a
  half-finished auto-applier rather than as the honest maximum._
- [x] **Autofilling inside an embedded frame, so the student never leaves the
  site — measured and built 2026-08-20.** Asked as "can we build the browser
  extension to auto fill applications without leaving the site". The answer is a
  partial yes and the numbers decided the shape of it. **Shipped for Greenhouse
  only — 537 open rows.** Lever was built and then deliberately pulled back out
  before commit (see below); SmartRecruiters and Ashby cannot be embedded at
  all. All three still apply through their own tab exactly as before, and the
  hand-off step says which of the two reasons applies to which.

  _**An `<iframe>` alone cannot do it, and that is not a header problem.**
  Greenhouse (both hosts) and Lever send no `X-Frame-Options` and no
  `frame-ancestors`, and both apply forms were confirmed to render fully inside
  a page served from our own origin — no JS framebusting, `load` fired, the
  Lever "SUBMIT YOUR APPLICATION" form and the Greenhouse posting both painted.
  But `iframe.contentDocument` came back **`null` on both**: the frame is
  cross-origin, so our page's JavaScript cannot read or write a single field in
  it. Embedding gets a form the student can look at and we cannot fill —
  strictly worse than a new tab, because it looks like we can._

  _**Only the extension can reach inside, via `all_frames: true`.** A content
  script is injected into subframes as well as top frames, so the fill would
  happen inside the embedded form; the parent page can trigger it by
  `postMessage` to `iframe.contentWindow`, which is the one cross-origin channel
  that does work. That would need the content script to verify both
  `event.source === window.parent` **and** `event.origin` against the same
  allowlist `EXTENSION_ORIGINS` already fails closed on — without it, any site
  could frame Greenhouse and trigger a fill with someone else's facts. So this
  removes the tab switch, **not** the extension install._

  _**Coverage is 702 of 1,890 open internships (37%), and 0% of scholarships.**
  Measured by apply host: Greenhouse 537 (400 + 105 + 30 + 2) and Lever 165 are
  frameable; **SmartRecruiters 1,056 sends `X-Frame-Options: SAMEORIGIN` and
  Ashby 127 sends `DENY`** — sampled four employers each, unanimous — so the
  single largest internship source is the one that cannot be embedded at all.
  USAJobs (21) is the student's own login.gov session. The 1,882 scholarships
  are bespoke sites, 1,559 of them scholarships.com pages carrying no form._

  _**The captcha risk was the gate, and it tested clean.** Both framed forms
  load bot detection — reCAPTCHA Enterprise on Greenhouse, hCaptcha on Lever —
  and both can see they are framed (`window.top !== window.self`). Rather than
  submit a real application to a real employer, which is not a test worth
  running, each captcha was asked to mint a token directly, framed vs
  top-level, same browser, seconds apart. **Greenhouse: `TOKEN OK, length
  2382` framed and `2382` top-level, identical.** Lever's invisible hCaptcha
  cannot be executed without a genuine submit gesture — it timed out in **both**
  contexts, so that hang is the harness, not the framing — and was measured at
  the initialisation layer instead: `checksiteconfig` answered `200 pass:true`
  with a valid `req` JWT, 2 challenge frames and the response field present,
  **identical framed and top-level**. So: Greenhouse is proven end to end;
  Lever shows no framing-attributable difference but its token was never
  minted, which is the residual and is recorded in §3._

  _**Lever is therefore withheld, not embedded — the finding was allowed to
  decide the code.** The first cut of this shipped Lever on the strength of its
  headers and its initialisation parity, which is permission plus a suggestive
  measurement, and not the measurement that matters. `EMBED_WITHHELD_HOSTS`
  now holds it: a separate list from `FRAMEABLE_ATS_HOSTS`, with a test
  asserting no host can appear in both, since a name in both lists would make
  the withholding silently do nothing. **The two lists are deliberately not
  collapsed into one boolean**, because the student-facing sentence differs —
  "this employer's board cannot be embedded" is true of SmartRecruiters and a
  lie about Lever, whose board permits framing and whose absence is our own
  caution. The hand-off step picks between the two sentences off `embedStatus`.
  Promoting Lever is a one-line move between the lists **and** a claim that
  someone watched a real submission land._

  _**Two false alarms along the way, both from my own harness.** reCAPTCHA is
  **lazy-loaded on first interaction**, so an early probe reported "never loads
  in a frame" when in truth nobody had touched the form; after typing one
  character the framed form had the enterprise API, the token field and one
  reCAPTCHA iframe, exactly like top-level. Worth remembering the general
  shape: measuring a lazily-initialised third party before interacting with it
  reads as a hard failure._

  _**The remaining cost is accepted rather than solved.** An embedded form hides
  the employer's address bar at exactly the moment a student is putting their
  name on a legal document. `EmbeddedApplyFrame` answers it by printing the real
  host above the frame ("you are filling in **job-boards.greenhouse.io** · the
  employer's own form") with an "open in a tab" escape hatch beside it, which is
  the same instinct as every other honesty marker here — but it is our word for
  the padlock, and that is strictly weaker than the padlock._

  _**What was built.** `isFrameableApplyUrl` / `FRAMEABLE_ATS_HOSTS` /
  `applyUrlHost` in `lib/apply/apply-url.ts`, beside the existing URL rules and
  pinned by tests that record the observed header for each host, so a change in
  someone else's policy gets argued about rather than silently absorbed. The
  extension's content script gains `all_frames: true` and a `postMessage`
  bridge; the wizard's hand-off step embeds for frameable hosts and keeps the
  tab flow otherwise. **The bridge's origin check is the new attack surface and
  is asserted by test, not by comment:** without it any site could frame the
  same Greenhouse form and shout "fill" at it, pulling a signed-in student's
  real facts into a document that site controls. Three conditions must hold —
  sender is `window.parent`, that parent is `window.top`, and its origin is a
  configured Instela origin — and `extension-invariants.test.ts` now also asserts
  the script never replies to a `"*"` target and still contains exactly one
  `fill` routine, so the embedded path cannot grow a second filler that drifts
  from `matchFieldKey`. **The parent page never handles the student's facts**:
  it posts a verb, and the values travel the existing service-worker → Instela API
  path into the frame._

  _**A real bug found by running it, which no test would have caught.** With no
  extension installed the "fill this form" button stayed **enabled** and the
  "you need the extension" note stayed hidden — the exact wrong way round. Two
  independent causes: the iframe finishes loading before the client component
  hydrates, so an `onLoad` handler attached during hydration never fires at
  all; and the content script is injected at `document_idle`, so even a
  correctly-timed single ping can arrive before anything is listening. Replaced
  with a poll that asks for ~4s before concluding absence, because concluding
  too early is the expensive direction — it tells a student whose extension
  works to go and install it. Verified after the fix: button disabled and the
  note shown at 2s and still at 7s, banner naming the host, escape hatch
  present, 24 form fields live in the frame._
- [ ] **Peer reviews** — the last Phase 06 item still open, deferred to Phase
  07 on the recommendation in section 1: it needs users and a moderation rule
  before the first review is written. Everything else in Phase 06 has shipped.
- [ ] **Points for applying, and referrals** — refused and deferred
  respectively. Both reasons are in the gamification entry in section 1.

---

## 7. Housekeeping

- [ ] **Explore's category pages no longer show a list; search and filters are one link deep (2026-11-03).** `/explore`, `?kind=internship`, `?kind=scholarship` and `?kind=scholarship&focus=merit` (and any old `view=deck` link) now return the Scout start screen (`exploreEntryFocus` in `lib/scout/focus.ts`, `ExploreScoutEntry`), before any data loads. Anything carrying a query, filter or explicit view still renders the results, so saved searches, alert emails (`See them in the feed: …/explore?kind=internship`) and shared links that carry filters work as before, **but an alert email's bare `/explore?kind=internship` link now lands on the Scout screen, not the list** (`lib/searches/searches.test.ts` pins that URL shape). The search box, filters and Funding plan are reachable only through the "or browse the full list" link (`view=list`) or a URL. Decide whether the quiet link stays, or whether the list should be removed from Explore for good.

- [ ] **The Cards deck is switched off, not deleted (2026-11-03).** Explore no longer renders `OpportunityDeck`, the "Cards | List | Funding plan" switch is gone, and nothing links to `view=deck` (sidebar Explore menu, portal tiles, "show more"). An old `?view=deck` URL now falls back to the normal default (Funding plan for scholarships, list otherwise). Left in place because the pivot is "for now": `components/discovery/OpportunityDeck.tsx`, the deck rules in `app/discovery.css`, and the `discovery` branches in `FilterPanel.tsx` (which set `view=deck` on submit, but only when `discovery` is passed, and nothing passes it). `lib/discovery/cards.ts` is **not** dead: Scout uses `toDiscoveryCard`. Delete the rest once Cards is definitely not coming back. Not reachable from the nav: Scout itself is linked only from the portal home, not the sidebar.

- [ ] **Dependency advisories surfaced during resume-parser installation.**
  `npm audit` reported 10 advisories, including a critical advisory on the existing
  Next 16.3.0 dependency (a fix is listed in 16.4.3), plus existing high-severity
  transitive/tooling advisories. The added parser packages were not named in the
  audit findings. No broad framework upgrade was mixed into the onboarding change;
  review and patch the dependency set before a production release.

- [x] **`npm run check` could not pass, and nothing in `src/` was the reason.**
  The untracked scratch directory `party game/` sits inside the repo with its
  own committed-to-disk `.next/` build output, and both halves of the check
  walk it. Measured 2026-09-02: `tsc --noEmit` reports 3 errors, all of them
  unresolved `@/` imports in `party game/src/`; `next lint` reports **9,139
  problems (654 errors)** and **every single file carrying one is under
  `party game/.next/`** — generated chunks, not source. Excluding that one
  path takes the app's own typecheck to clean and `eslint` on the changed
  component to exit 0, and the suite is green at **730 tests**.

  _Fixed the same day, because it turned out to block **`next build`** and not
  just the quality gate — so it stood directly between the repo and a
  deployment. `party game/` is a **fully self-contained Next project**: its own
  `tsconfig.json`, `package.json`, `node_modules` and `eslint.config.mjs`. That
  is also why its errors are what they are — its `@/*` imports were resolving
  against **this** project's `./src`, so they could never have succeeded here.
  This repo's config had no business reading it. Excluded in three places, one
  line each: `tsconfig.json` `exclude`, `eslint.config.mjs` `globalIgnores`,
  and a new `.vercelignore` — the last because its `.next/` alone is **168MB**
  and was being uploaded on every deploy. Nothing inside that folder was
  touched. After: typecheck clean, lint clean, 730 tests, `next build`
  succeeds._

  _**Worth keeping:** a second project nested inside this one is invisible to
  every tool until it is not, and then it fails in a place that looks like your
  own code — `next build` reported a type error and named a file, and the file
  belonged to a different application._

- [ ] **`GITHUB_TOKEN` would also help the link checker's neighbours.** Not
  required — the link checker does not call GitHub — but noted so the two
  rate-limit stories are not confused with each other.

- [ ] **CI installs with `npm install`, not `npm ci`, because the lockfile is
  generated on Windows and is incomplete for Linux.** Found 2026-08-23 when the
  first real `ingest-fast` run on GitHub failed before polling anything:
  `Missing: @emnapi/runtime@1.11.3 from lock file`.

  _Not a stale lockfile, and **not** the Node version — that was my first
  diagnosis and it was wrong; the second run used Node 24 and failed
  identically. The actual cause: `@tailwindcss/oxide-wasm32-wasi` and
  `@img/sharp-wasm32` are optional packages that declare
  `@emnapi/core ^1.11.1` / `@emnapi/runtime ^1.11.1`, and the only @emnapi
  entries the lock carries are **1.10.0**, nested under an unrelated package.
  On Windows npm installs the native `win32` bindings and never materialises
  those wasm subtrees, so it never writes their dependencies into the lock;
  on Linux `npm ci` validates the whole tree, finds the hole, and refuses.
  Regenerating on Windows cannot fix it — Windows npm will never expand a
  subtree it does not need._

  _Worked around by switching all seven workflows to
  `npm install --no-audit --no-fund`, with the reasoning written at the top of
  each file. **The cost, stated plainly: CI no longer installs byte-identical
  dependencies to the lock.** That is acceptable for these workflows
  specifically — none builds the app or runs the test suite; every one runs a
  `tsx` script needing dotenv, drizzle and postgres — and would not be
  acceptable for a build or release job._

  _**To close:** regenerate `package-lock.json` once on Linux (any x64 box, a
  WSL distro, or a container) and commit it, then put `npm ci` back in the
  seven workflows. Neither WSL (present, no distro) nor Docker is installed on
  the dev machine, which is why this was not simply fixed at the source._
- [x] **Nothing has been pushed.** _Stale as of 2026-08-26: `master` is level
  with `origin/master`, 0 commits ahead. This is what made the scheduled
  workflows able to fire at all — GitHub only runs a `schedule` trigger from
  the default branch._

- [ ] **Local `master` carries two commits that must not be pushed until their
  migrations are applied to production.** INS-012 (`0025_source_registry`) and
  INS-013 (`0026_ingestion_state_machine`) were committed locally and never
  released — the ledger says so — and production has neither: measured
  2026-10-26, `select confirmed_at from postings` fails with `42703 column does
  not exist`. INS-013 rewrote `persist.ts` and `ingest-fast.ts` to write those
  columns, and the `ingest-fast` cron runs **whatever `master` holds on GitHub**
  against the production database. So a plain `git push` would turn every
  scheduled ingest red until the migrations land. The landing page was shipped
  around this rather than through it: built on a branch from `origin/master`,
  pushed alone, and the two INS commits rebased on top of it locally. **To
  close:** apply 0025 and 0026 to production (INS-055's explicit release
  prompt), then push.

  _**2026-11-01: the database half is stale.** Measured before the remodel deploy: the shared database has 31 migrations applied (`drizzle.__drizzle_migrations`), `postings.confirmed_at` and the `sources` table both exist. What is still true: the commits are not on `origin/master`, so the cron still runs the old ingest code. Confirm 0029 (`profiles.funding_goal`) by name before declaring it in the schema, then push and close this._

- [ ] **Migration `0029_funding_goal` is committed locally, not pushed, not
  applied.** Adds `profiles.funding_goal` for the scholarship Plan view's goal
  meter (released 2026-10-26 as `bb0fb59` without it). It sits on top of the
  two INS migrations and the upstream `0027_internship_details` and
  `0028_merit_aid` migrations because `db:migrate` applies in journal order
  and production is still missing 0025/0026 (entry above). Until it
  lands, `lib/profile/funding-goal.ts` reads the column by name, treats `42703`
  as "goals unavailable", and the meter hides its "how much do you need to
  cover?" prompt — so signed-in students see submitted/saved totals but cannot
  set a goal. Deliberately **not** declared in `db/schema.ts` yet: `getProfile`
  selects every declared column, so declaring it first would 500 every
  signed-in page. After applying, declare it and fold the module into
  `profile/store.ts`.

  _The merge with `origin/master` preserved its published migration IDs
  `0027`/`0028`, moved the unreleased local migrations to `0029`–`0031`, and
  made the journal timestamps strictly increasing so no migration is skipped
  after an earlier timestamp is recorded._

  _**2026-11-01: the database half is stale.** Measured before the remodel deploy: the shared database has 31 migrations applied (`drizzle.__drizzle_migrations`), `postings.confirmed_at` and the `sources` table both exist. What is still true: the commits are not on `origin/master`, so the cron still runs the old ingest code. Confirm 0029 (`profiles.funding_goal`) by name before declaring it in the schema, then push and close this._

- [ ] **The explore analytics Server Action is a public POST.**
  `trackExploreEvent` (`app/explore/actions.ts`) accepts only the six explore
  event names and every prop still passes `sanitize`, so nothing identifying
  can get in — but anyone can inflate those six counts by calling it. Fine for
  counts nobody cites yet; worth a rate limit before any of them is quoted.

- [x] **Production gets `DATABASE_URL` from a `.env` file the Vercel CLI uploads, not from Vercel's environment.**
  Found 2026-10-26 deploying the nav change from a clean checkout of
  `origin/master`: the build failed with `DATABASE_URL is not set`, because
  `vercel env ls` holds no `DATABASE_URL` at all (nor any `ADMIN_EMAILS`,
  `GITHUB_TOKEN`, etc.). Every earlier deploy worked only because
  `.vercelignore` exists, which makes the CLI use it *instead of*
  `.gitignore` -- so the gitignored local `.env`, secrets included, is
  uploaded with each deploy and Next reads it. Two consequences: (1) a deploy
  from any checkout without a `.env` fails (a git-push-triggered deploy would
  too -- a push to `origin/master` did **not** create a deployment, so deploys
  are CLI-only today); (2) a deploy from a dirty working tree ships that
  tree's unreleased code *and* its `.env`. Worked around by deploying a
  worktree of `origin/master` with `.env` copied in. **To close:** set the
  real variables in Vercel and add `.env*` to `.vercelignore`.
  _Fixed during the authorized 2026-10-26 onboarding release: DATABASE_URL is now
  a production Vercel secret, NEXT_PUBLIC_SITE_URL is set to the live origin,
  and `.vercelignore` excludes `.env*` and local test/tool artifacts. Vercel built
  successfully without an uploaded .env; authenticated live resume uploads and
  profile saves passed. Student SSO providers are empty, optional resume AI is off,
  and the billing rollout flag remains off._

- [ ] **React error #441 logged twice on instela.org/explore (signed out).**
  Seen 2026-10-26 right after the nav-size deploy: "Minified React error #441"
  plus "unhandled render error". Not investigated; the deploy changed only
  CSS, a class and a wrapper span, so it is probably older, but it was not
  compared against the previous deployment.

- [ ] **There is no staging environment, so "run it locally" and "change the
  live site" are not separate things for data.** Found 2026-09-23 while
  answering when the market-ready plan's changes would reach the live site.
  Local `.env` and Vercel point at the **same Supabase project** (§2's sign-in
  entry: the local values were copied up to Vercel), and the word "staging"
  appears in no config or doc in the repo — only in
  `docs/plans/INSTELA_MARKET_READY_MASTER_IMPLEMENTATION_PLAN.md`, which assumes one for
  INS-011, 023, 036 and 054. Consequences: (1) a migration or backfill run from
  a dev machine changes what the live site shows immediately, with no deploy;
  the plan's early backfills (terms, amounts, trust flags, INS-004-009) rewrite
  real rows that the currently-deployed code will then read. (2) The GitHub
  Actions crons run `master`'s code against that same database, so pushing to
  `master` changes live behaviour even if the website is not redeployed.
  _Not verified: whether a push to `master` also auto-deploys the site.
  `.vercel/project.json` exists (CLI-linked) and the sign-in fix was deployed
  with the Vercel CLI, but `gh` is not installed here and the Vercel project's
  Git integration was not inspected. The `origin` remote is still
  `arc-explore` (see above). To close: create a second Supabase project and a
  Vercel preview environment pointing at it, rehearse migrations and backfills
  there, and record how a production release is actually triggered._

- [x] **The ingest crawler introduced itself with the old product name, a URL
  that went nowhere, and the owner's email address.** `USER_AGENT` in
  `lib/ingest/http.ts` was still `internship-tracker/0.1 (+https://github.com/;
  contact: bennettch1213@gmail.com)` — sent to ~1,100 employer ATS boards and
  every scholarship host we scrape. Three faults: it named a product that no
  longer exists, its "contact us" URL was a **bare github.com with no
  repository on the end**, and it published a personal email to every host.
  Found while adding the IUP scraper, which would have inherited it. Now
  matches the link checker's string exactly, so an operator who looks us up
  from either request lands in the same place, and the email is gone — the
  repository is the better contact route and is not a personal identifier.
  **Note this raises the stakes on the rename below: two crawler strings now
  advertise `/instela`, and both 404 until it happens.**

- [ ] **The GitHub repository is still named `arc-explore`.** The rebrand to
  Instela is complete in the code (0 stale references) but the remote is still
  `github.com/bennettc1213/arc-explore.git`. Two concrete costs, not cosmetics:
  the link checker's User-Agent now advertises
  `github.com/bennettc1213/instela` as the courtesy contact for the ~1,100
  employer boards it polls, and **that URL 404s** — so a board admin who looks
  us up finds nothing; and `extension/README.md` and the docs point at the new
  name too. Renaming in Settings → Repository name is enough; GitHub redirects
  the old URL, so the local remote keeps working and can be updated with
  `git remote set-url` afterwards.
- [ ] **No real students have used any of this.** Phase 02's end-to-end line is
  `[~]` for that reason: automated browser walkthroughs pass, no human has run
  the loop. Phase 07 is where that changes.
- [x] **`.mcp.json` was pointing two servers at npm names that npm has since
  seized.** Found 2026-08-23 while wiring keyless MCP tools. The `fetch` entry
  ran `npx -y mcp-server-fetch` and the `git` entry ran `npx -y mcp-server-git`;
  both names now resolve to `0.0.1-security`, npm's **"security holding
  package"** placeholder — the marker npm leaves after taking a package down —
  and both are flagged upstream as canary/honeypot packages published to
  `github.com/theinfosecguy/npx-canary`. A holding package carries no
  executable, so whatever those entries were doing lately was failing rather
  than running, but they had been configured to `npx -y` an arbitrary name on
  every session start, which is the shape of the problem rather than the
  version of it. _Replaced with maintained equivalents that verify against real
  npm metadata: `mcp-fetch` (matiasngf, repo + homepage) and
  `@cyanheads/git-mcp-server` (cyanheads, repo + homepage)._
- [~] **`.mcp.json` re-vetted 2026-08-24 via `/mcp-magnet`; one entry removed,
  two knowingly kept, one added.** Every npm-backed entry was re-checked
  against full metadata (name, version, description, repository, maintainers),
  not just `npm view version` — the check that let the canary packages through
  last time. **Nothing is a canary now.** `mcp-server-sqlite` was checked
  specifically because its name matches the shape of the two honeypots
  (`mcp-server-fetch`, `mcp-server-git`) and it is genuine: real repo, real
  maintainer. `chrome-devtools-mcp` is first-party Google (three maintainers
  including `google-wombot`).

  _**`sqlite` was removed, and not for safety — for relevance.** This project
  has no SQLite database: zero `.sqlite`/`.db` files and no `better-sqlite3`,
  the stack is `postgres` + `drizzle-orm`. A database tool wired to a database
  that does not exist can only ever fail or operate on a file nobody intended.
  It was also v0.0.2, single maintainer._

  _**`postgres` was added, pinned, and takes its credential by env expansion.**
  `@henkey/postgres-mcp-server@1.0.7` — **not** the registry's suggested
  `@modelcontextprotocol/server-postgres`, which npm marks
  `deprecated: "Package no longer supported"`. Worth knowing as a gap in the
  tooling: `/mcp-magnet`'s discovery script verified that package's version and
  publisher and reported it "official", but **it does not read npm's
  deprecation flag** — so a verified-and-official result is not the same as a
  maintained one. Three deliberate hardenings, each against a specific failure:
  the connection string is `${DATABASE_URL}` rather than a literal, because
  `.mcp.json` is tracked by git and a Supabase password in repo history is
  undone only by rotating the password; it is passed via `env` rather than
  `--connection-string`, because an argument is readable in the process list;
  and the version is **pinned**, because `npx -y` executes whatever the name
  resolves to at run time and this one is pointed at the live database._

  _**It has full read/write against a database that bypasses RLS**, which is
  the owner's explicit decision, taken over the recommendation of a read-only
  Postgres role. HANDOFF.md §6 is the context: the app connects as table owner,
  so nothing in the database layer will stop a mistaken `UPDATE`. Worth
  revisiting the read-only role once there are real students' rows in there._

- [ ] **`postgres` will not connect until `DATABASE_URL` is a real environment
  variable.** It lives in `.env`, which Claude Code does not read — `${...}` in
  `.mcp.json` expands from the process environment only. On Windows:
  `[System.Environment]::SetEnvironmentVariable("DATABASE_URL", "<the value
  from .env>", "User")`, then restart the editor. Until then the server starts
  and fails to connect; nothing else is affected.

- [~] **Two `.mcp.json` entries are low-confidence and were knowingly kept.**
  `time-mcp-server` publishes **no repository and no homepage** and has one
  maintainer — it resolves and it is probably fine, but nothing about it is
  checkable, which is exactly the profile the entry above turned out to have.
  And `parse` (`https://api.parse.bot/mcp`) is **not keyless** — it is the
  metered Parse scraping API this project already tracks a credit balance for
  (section 1), so it does not belong in a "free tools" set and should not be
  assumed usable without checking that balance. **Both were re-confirmed
  2026-08-24 and deliberately kept** — the owner's call, on the reasoning that
  removing a working tool on suspicion is its own cost. Recorded so the file is
  not read as uniformly verified.
