# Changelog

All notable changes to this project will be documented in this file.

## [1.7.6] - 2026-12-30

### Fixed
- `reverse_calc` says "No price works" for a negative or zero max price, the same as `analyze_deal`; a missing max price in `analyze_deal` reads N/A.
- `reverse_calc` heading says "Withheld" when the API withholds the price.
- `market_data` merges a separate ZIP only when it is not already a whole number in the address.
- A 200 response that is not JSON is reported as a changed response, not an outage.

## [1.7.5] - 2026-12-24

### Fixed
- `analyze_deal` now shows the max offer section when no price passes, and says so, instead of leaving it out.
- `market_data` uses a ZIP given in the `zip` field.

## [1.7.4] - 2026-12-23

### Fixed
- A request that gets no answer within 60 seconds now fails with a clear "no answer within 60s" message instead of hanging, and an outage or HTML error page reads "DFP API unavailable" instead of a JSON parse error.
- When the API withholds an answer, the output says so on a `**Withheld:**` line.
- The npm package ships only `index.js`, `README.md`, `LICENSE` and `CHANGELOG.md`.

## [1.7.3] - 2026-12-16

### Fixed
- The capex line no longer ends with a stray space when the capex note is empty. Test hardening only otherwise.

## [1.7.2] - 2026-12-09

### Changed
- DealFlowPro is invite-only. Docs and setting descriptions no longer offer free API keys or pay-as-you-go credits; keys and balances already issued keep working.

## [1.7.1] - 2026-12-09

### Fixed
- The CapEx line says "not included" only when the API sends an explicit null; when the key is missing it prints nothing.

## [1.7.0] - 2026-12-07

### Changed
- **Numbers change (hosted API):** year 1 of the hold is today's income and expenses; growth starts in year 2. Average cash-on-cash, IRR, equity multiple, sale value and the max prices built on them are lower than before on a deal with positive growth.
- `assumptions` now takes every key the hosted API takes (sale costs, income and expense growth, closing costs, amortization, second mortgage and interest-only settings, rehab). Before this, those keys were silently dropped and the answer used your saved assumptions. Unknown keys are now rejected.
- `score_deal` accepts hold period, exit cap, sale costs and both growth rates, as well as the interest basis.

### Fixed
- The CapEx line reported "not included" when CapEx had been applied.

### Added
- Results list the hold, sale and growth assumptions used.

## [1.6.1] - 2026-11-30

### Changed
- Wording only; no number changes. The `reverse_calc` `cash-on-cash` target is described as what it solves for: the average cash-on-cash return over the holding period. The single-year result in `analyze_deal` and `score_deal` is labelled "Year-1 Cash-on-Cash".

## [1.6.0] - 2026-11-25

### Changed
- Hyphen keys in and out, matching the hosted API (Spec 535). Tool inputs are now `purchase-price`, `monthly-income`, `monthly-expenses`, `monthly-capex`, `property-address`, `property-name`, `year-built`, `income-source`, `expense-source`, and the `reverse_calc` targets `cap-rate`, `cash-on-cash`, `price-per-unit` (`dscr`, `irr` and `units` are unchanged). Every key in the API response is hyphen-case too, and the bridge reads it that way. **If you call the tools with the old underscore names, switch to the hyphen names.** The hosted API still accepts the old underscore request spellings, but they are deprecated and logged.
- Expenses are never assumed. When `monthly-expenses` is omitted the bridge no longer sends 0 (and the old "50% of income" text is gone): NOI and the ratios built on it are withheld, with the reason, and nothing is estimated. A typed 0 is sent as 0.
- Removed the false defaults text. The assumption overrides no longer claim "(default 25)", "(default 6.5)", "(default 7)" or "(default 5)", and the scenario descriptions no longer claim a 7% or 5% vacancy: omitted assumptions use your account's saved assumption, and one the account has not set makes the call fail naming it.

### Added
- A 422 `missing_inputs` from the API is shown as a clear message listing each missing input key, the reason, and what it withholds, instead of a generic error.

## [1.5.0] - 2026-11-21

### Changed
- `units` is now required on `analyze_deal`, `score_deal` and `reverse_calc`. The hosted API rejects a deal without it: the unit count turns your account's CapEx ($/unit/yr) setting into the monthly CapEx reserve, the same CapEx the DealFlowPro lead page uses. Before this, a call without `monthly_capex` was underwritten with no CapEx at all.
- Results now say which monthly CapEx the numbers used and where it came from (your setting x units / 12, or the `monthly_capex` you gave).

### Added
- Optional `monthly_capex` on all three tools: a monthly CapEx reserve for this deal, used as-is.

## [1.4.0] - 2026-10-28

### Added
- `reverse_calc` accepts a `price_per_unit` target (maximum price per unit in dollars; requires `units`). The solved price is the target times `units`, and it can be the binding constraint alongside cap rate, cash-on-cash, DSCR and IRR.

### Changed
- `reverse_calc` now rejects an unrecognized or non-numeric target with a 400 that names it, instead of silently ignoring it and pricing the deal on the remaining targets. Requires the hosted server update that ships the same change.

## [1.3.0] - 2026-10-21

### Added
- Optional `interest-basis` and `second-mortgage-interest-basis` (`365-360` or `30-360`) in `assumptions` on `analyze_deal`, `reverse_calc` and `score_deal`. 365/360 accrues interest at rate x 365/360 (the commercial and agency convention): the amortizing payment and DSCR are unchanged, while interest-only payments, loan balances, sale proceeds and IRR move. Omitted, the account's Settings default applies. `score_deal` accepts only these two overrides; any other key returns a 400.

## [1.2.9] - 2026-10-16

### Changed
- **`analyze_deal` and `reverse_calc` now default to the `current` scenario, matching the hosted server and the REST API.** Previous versions hard-coded `proforma`, which applies forward-looking defaults (5% vacancy instead of 7%) and returns more favorable figures for the same deal. On a 24-unit test deal the same inputs gave a 5.49% cap rate and +2.0% IRR under `proforma` and 5.26% and -0.7% under `current`. **If you relied on the old numbers, pass `scenario: "proforma"`.**

### Added
- Optional `scenario` (`current` or `proforma`) on `analyze_deal` and `reverse_calc`.

No change to the DFP Score inputs or to `score_deal` and `market_data`.

## [1.2.8] - 2026-10-16

### Added
- `market_data`: the text output adds a **Flood Boundary** row when the API reports `near_boundary: true`, listing the nearby zones. The remote API now returns `near_boundary`, `nearby_zones`, `advisory`, `interpolated` and `geocode_confidence` under `flood_zone`. `near_boundary` is true only when a hazard zone (A or V) and a non-hazard zone are both within a short buffer of the geocoded point, so `false` does not mean the property is far from a zone edge.
- `analyze_deal` and `score_deal`: optional `income_source` and `expense_source` (for example `RentRoll`, `T12`, `OM`, `Screen`). They raise the confidence rating on the result.

### Changed
- `property_address` is now described as the full street address that drives the market data behind the DFP Score. Without it the market component is understated.

No change to scoring or to the numbers returned for the same inputs.

## [1.2.7] - 2026-10-06

### Changed
- README: DealFlowPro is now listed in the Claude Connectors Directory (published 2026-10-06 as a community connector); the README links the listing and keeps the custom-connector path.
- README: dropped the "first real estate underwriting tool in the MCP ecosystem" claim, which could not be verified.
- README: corrected three stale statements. Auth is a Bearer key or, on the remote endpoint, an OAuth sign-in; the four saved-pipeline tools on the remote server are MCP-only; the `~$0.01/call` eval figure contradicted the pay-as-you-go price and was removed.

No functional change to the stdio server. This release exists so npmjs.com and the MCP Registry serve the corrected README, which only refresh on publish.

## [1.2.6] - 2026-08-24

### Changed
- README: corrected the claude.ai connection path. It named `Settings → Integrations → Add Custom Connector`, which no longer exists; the current path is `Customize → Connectors → "Add custom connector"`.
- README: documented the Team/Enterprise variant, which was missing entirely. Members on those plans cannot add a custom connector themselves — an organization Owner adds it once under `Organization settings → Connectors → Add → Custom`, after which each member connects their own DealFlowPro account.
- README: added the pre-filled install link (`claude.ai/customize/connectors?modal=add-custom-connector&...`) as an "Add DealFlowPro to Claude" button, and stated plainly that DealFlowPro is a custom connector rather than a Connectors Directory listing.

No functional change — this release exists so npmjs.com serves the corrected README, which only refreshes on publish.

## [1.2.5] - 2026-06-25

### Changed
- `score_deal` tool description aligned with the DFP-served MCP endpoint (`mcp_tools.php`). Both now read "Quick screening — returns the 0-100 DFP Score with quality grade." Previous npm description ("Quick DFP Score (0-100) and key metrics") was accurate but less detailed.
- Bumped `server-card.json` version (was stale at `1.2.2`).

## [1.2.4] - 2026-06-25

### Changed
- Bumped `@modelcontextprotocol/sdk` from `^1.12.0` to `^1.29.0` (17 minor versions of SDK improvements)
- Bumped `zod` from `^4.0.0` to `^4.4.3`

### Fixed
- Declared `zod` as an explicit dependency (was transitive-only through SDK; now pinned in `package.json` for stable version resolution)

## [1.2.3] - 2026-05-29

### Added
- Sends `User-Agent: dealflowpro-mcp/1.2.3` on every API call so MCP-originated traffic can be distinguished from direct API use in server-side audit logs

## [1.2.2] - 2026-05-28

### Improved
- Added npm keywords for better discoverability: `claude`, `anthropic`, `mcp-server`, `mcp-tools`, `commercial-real-estate`, `cap-rate`, `investment-analysis`
- Updated server-card.json version (was stale at 1.0.1)
- Added demo screenshot to README

## [1.2.1] - 2025-05-25

### Fixed
- market_data: flood zone null values no longer incorrectly display as "Not in flood zone"

## [1.2.0] - 2025-05-25

### Removed
- Removed fabricated `verdict` field from analyze and score API responses — the app uses manual pipeline stages, not auto-verdicts

### Fixed
- Server version in MCP handshake now matches package.json
- Header comment lists all 4 tools and both environment variables
- API: removed unused `property_address` from reverse-calc endpoint (data minimization)

### Changed
- Added Glama badge to README
- Fixed reverse_calc example prompt in README to include required monthly_income

## [1.0.1] - 2025-05-21

### Added
- `market_data` tool — flood zone, neighborhood income, job growth for any address
- Smithery registry support (`smithery.yaml`)
- MCP Registry support (`server.json` with `mcpName`)
- Dockerfile for Glama introspection checks
- `.well-known/mcp/server-card.json` for Smithery scanning

## [1.0.0] - 2025-05-20

### Added
- Initial release
- `analyze_deal` tool — full multifamily deal analysis with DFP Score, cap rate, DSCR, cash-on-cash, IRR, max offer price, and yearly cashflows
- `score_deal` tool — quick screening with DFP Score and verdict (Quick Review / Lead Underwriting / Closed Leads)
- `reverse_calc` tool — back-solve max offer price from target return metrics
- Formatted markdown output for all tools
- Published to npm as `dealflowpro-mcp`
