#!/usr/bin/env node
/**
 * Smoke tests for DealFlowPro MCP Server.
 *
 * Spawns the server with a dummy API key and sends JSON-RPC messages
 * over stdio to verify initialization and tool registration.
 */

import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SERVER_PATH = join(__dirname, "index.js");

let passed = 0;
let failed = 0;

function assert(condition, msg) {
  if (condition) {
    console.log(`  PASS: ${msg}`);
    passed++;
  } else {
    console.error(`  FAIL: ${msg}`);
    failed++;
  }
}

function sendJsonRpc(proc, id, method, params = {}) {
  const msg = JSON.stringify({ jsonrpc: "2.0", id, method, params });
  proc.stdin.write(msg + "\n");
}

function parseResponses(data) {
  return data
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

async function runTests() {
  console.log("DealFlowPro MCP Server — smoke tests\n");

  const proc = spawn("node", [SERVER_PATH], {
    env: { ...process.env, DFP_API_KEY: "test_dummy_key" },
    stdio: ["pipe", "pipe", "pipe"],
  });

  let stdout = "";
  proc.stdout.on("data", (chunk) => {
    stdout += chunk.toString();
  });

  let stderr = "";
  proc.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  // Send initialize request
  sendJsonRpc(proc, 0, "initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "test-runner", version: "1.0.0" },
  });

  // Wait for initialize response, then request tool list
  await new Promise((resolve) => setTimeout(resolve, 1500));

  sendJsonRpc(proc, 1, "tools/list", {});

  await new Promise((resolve) => setTimeout(resolve, 1000));

  // Parse responses
  const responses = parseResponses(stdout);

  // Test 1: Server responds to initialize
  const initResp = responses.find((r) => r.id === 0);
  assert(initResp != null, "Server responds to initialize");

  // Test 2: Protocol version returned
  assert(
    initResp?.result?.protocolVersion != null,
    "Returns protocol version: " + (initResp?.result?.protocolVersion ?? "missing")
  );

  // Test 3: Server name is DealFlowPro
  assert(
    initResp?.result?.serverInfo?.name === "DealFlowPro",
    "Server name is DealFlowPro"
  );

  // Test 4: Tools capability advertised
  assert(
    initResp?.result?.capabilities?.tools != null,
    "Advertises tools capability"
  );

  // Test 5: tools/list returns tools
  const toolsResp = responses.find((r) => r.id === 1);
  const tools = toolsResp?.result?.tools || [];
  assert(tools.length === 4, `Registers 4 tools (got ${tools.length})`);

  // Test 6-9: Each expected tool is present
  const expectedTools = ["analyze_deal", "score_deal", "reverse_calc", "market_data"];
  for (const name of expectedTools) {
    assert(
      tools.some((t) => t.name === name),
      `Tool "${name}" is registered`
    );
  }

  // Test 10: Each tool has inputSchema
  for (const tool of tools) {
    assert(
      tool.inputSchema?.type === "object",
      `Tool "${tool.name}" has valid inputSchema`
    );
  }

  // Test 11: units is required on the three underwriting tools (the API rejects a deal without it, 2026-11-21)
  for (const name of ["analyze_deal", "score_deal", "reverse_calc"]) {
    const tool = tools.find((t) => t.name === name);
    assert(
      Array.isArray(tool?.inputSchema?.required) && tool.inputSchema.required.includes("units"),
      `Tool "${name}" requires units`
    );
  }

  // Test 12: tool input schemas use hyphen parameter names, none of the old underscore names
  const props = (name) => Object.keys(tools.find((t) => t.name === name)?.inputSchema?.properties || {});
  const targetProps = Object.keys(
    tools.find((t) => t.name === "reverse_calc")?.inputSchema?.properties?.targets?.properties || {}
  );
  const hyphenExpected = {
    analyze_deal: ["purchase-price", "monthly-income", "monthly-expenses", "monthly-capex", "property-address", "year-built", "income-source", "expense-source", "units"],
    score_deal: ["purchase-price", "monthly-income", "monthly-expenses", "monthly-capex", "property-address", "income-source", "expense-source", "units"],
    reverse_calc: ["monthly-income", "monthly-expenses", "monthly-capex", "units"],
  };
  for (const [name, expected] of Object.entries(hyphenExpected)) {
    const have = props(name);
    for (const key of expected) {
      assert(have.includes(key), `Tool "${name}" has parameter "${key}"`);
    }
  }
  for (const key of ["cap-rate", "cash-on-cash", "price-per-unit", "dscr", "irr"]) {
    assert(targetProps.includes(key), `reverse_calc target "${key}" is present`);
  }
  const oldNames = ["purchase_price", "monthly_income", "monthly_expenses", "monthly_capex", "property_address", "property_name", "year_built", "income_source", "expense_source", "cap_rate", "cash_on_cash", "price_per_unit"];
  for (const tool of tools) {
    const all = [...props(tool.name), ...(tool.name === "reverse_calc" ? targetProps : [])];
    const bad = all.filter((k) => oldNames.includes(k));
    assert(bad.length === 0, `Tool "${tool.name}" has no underscore parameter names${bad.length ? " (found " + bad.join(", ") + ")" : ""}`);
  }
  // No false defaults text in descriptions
  const allSchemaText = JSON.stringify(tools);
  assert(!/\(default \d/.test(allSchemaText), "No '(default N)' assumption claims in tool schemas");
  assert(!/50% of income/.test(allSchemaText), "No '50% of income' expense assumption text");

  // Every assumption key the hosted API takes is declared, and unknown keys are refused rather than dropped
  const assumptionSchema = (name) => tools.find((t) => t.name === name)?.inputSchema?.properties?.assumptions || {};
  const apiKeys = ["down-payment", "closing-costs", "interest-rate", "amortization-period", "vacancy-rate", "holding-period", "exit-cap-rate", "exit-closing-costs", "annual-income-growth", "annual-expense-growth", "rehab-budget", "first-mortgage-amount", "has-second-mortgage", "second-mortgage-amount", "second-mortgage-rate", "second-mortgage-amortization", "interest-only-first", "interest-only-period-first", "interest-only-second", "interest-only-period-second", "interest-basis", "second-mortgage-interest-basis"];
  for (const name of ["analyze_deal", "reverse_calc"]) {
    const have = Object.keys(assumptionSchema(name).properties || {});
    assert(apiKeys.every((k) => have.includes(k)) && have.length === apiKeys.length, `Tool "${name}" declares all ${apiKeys.length} assumption keys`);
    assert(assumptionSchema(name).additionalProperties === false, `Tool "${name}" rejects unknown assumption keys in its schema`);
  }
  sendJsonRpc(proc, 2, "tools/call", { name: "score_deal", arguments: { "purchase-price": 1000000, units: 10, "monthly-income": 10000, assumptions: { "vacancy-rate": 5 } } });
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const refused = parseResponses(stdout).find((r) => r.id === 2);
  assert(/vacancy-rate|Unrecognized/i.test(JSON.stringify(refused ?? {})) && (refused?.error || refused?.result?.isError), "score_deal refuses an unsupported assumption key instead of dropping it");

  // capexLine: "not included" only when the API says so with an explicit null; a missing key prints no CapEx line
  const { createServer } = await import("http");
  const capexText = async (usedBlock) => {
    const api = createServer((req, res) => {
      req.resume();
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ success: true, data: { "dfp-score": { score: 70, band: { label: "Good" } }, "key-metrics": {}, "assumptions-used": usedBlock } }));
    });
    await new Promise((r) => api.listen(0, "127.0.0.1", r));
    const p = spawn("node", [SERVER_PATH], { env: { ...process.env, DFP_API_KEY: "test_dummy_key", DFP_API_URL: `http://127.0.0.1:${api.address().port}` }, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (c) => (out += c.toString()));
    // Wait for each response by its id instead of a fixed sleep, and always stop the child and the mock server.
    const waitFor = async (id) => {
      for (let i = 0; i < 100; i++) {
        const hit = parseResponses(out).find((r) => r.id === id);
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 100));
      }
      return undefined;
    };
    try {
      sendJsonRpc(p, 0, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test-runner", version: "1.0.0" } });
      await waitFor(0);
      sendJsonRpc(p, 1, "tools/call", { name: "score_deal", arguments: { "purchase-price": 1000000, units: 10, "monthly-income": 10000 } });
      return JSON.stringify((await waitFor(1)) ?? {});
    } finally {
      p.kill();
      api.close();
    }
  };
  const withKey = await capexText({ "capex-basis": "monthly_capex_given", "monthly-capex-total": 500 });
  assert(withKey.includes("CapEx:** $500/mo"), "capexLine prints the monthly CapEx when the API sends it");
  const explicitNull = await capexText({ "capex-basis": "none", "monthly-capex-total": null, "capex-note": "no CapEx entered" });
  assert(explicitNull.includes("CapEx:** not included"), "capexLine says not included when the API sends an explicit null");
  const emptyNote = await capexText({ "capex-basis": "none", "monthly-capex-total": null });
  assert(emptyNote.includes("CapEx:** not included.\\n\\n") && !emptyNote.includes("not included. \\n"), "capexLine leaves no trailing space when capex-note is empty");
  const keyMissing = await capexText({ "capex-basis": "monthly_capex_given" });
  assert(keyMissing.includes("DFP Score: 70") && !keyMissing.includes("CapEx:**"), "capexLine prints nothing (not \"not included\") when the API omits monthly-capex-total");

  // Versions agree everywhere, and the published server card matches what the running server lists
  const { readFileSync } = await import("fs");
  const readJson = (f) => JSON.parse(readFileSync(join(__dirname, f), "utf8"));
  const pkgVersion = readJson("package.json").version;
  assert(readJson("manifest.json").version === pkgVersion, "manifest.json version matches package.json");
  assert(readJson("server.json").version === pkgVersion && readJson("server.json").packages[0].version === pkgVersion, "server.json versions match package.json");
  const changelogTop = (readFileSync(join(__dirname, "CHANGELOG.md"), "utf8").match(/^## \[(?!Unreleased\])([^\]]+)\]/m) || [])[1]; // an [Unreleased] section above it is allowed
  assert(changelogTop === pkgVersion, "CHANGELOG.md's newest entry is the package.json version (" + changelogTop + " vs " + pkgVersion + ")");
  const card = readJson(".well-known/mcp/server-card.json");
  assert(card.serverInfo.version === pkgVersion, "server card version matches package.json");
  assert(
    JSON.stringify(card.tools.map((t) => t.name)) === JSON.stringify(tools.map((t) => t.name)),
    "server card lists the same tools as tools/list"
  );
  for (const t of tools) {
    const c = card.tools.find((x) => x.name === t.name);
    assert(
      JSON.stringify(Object.keys(c?.inputSchema?.properties || {})) === JSON.stringify(Object.keys(t.inputSchema.properties || {})) &&
        JSON.stringify(c?.inputSchema?.required || []) === JSON.stringify(t.inputSchema.required || []),
      `server card input keys and required list for "${t.name}" match tools/list`
    );
    const noDesc = (o) => JSON.stringify(o, (k, v) => (k === "description" ? undefined : v));
    assert(noDesc(c?.inputSchema) === noDesc(t.inputSchema), `server card schema types, enums and bounds for "${t.name}" match tools/list`);
  }

  // callApi / formatters against a mock API: an HTML error page, and the API's withheld reason
  const callMock = async (handler, toolName, args) => {
    const api = createServer((req, res) => { let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => handler(res, body)); });
    await new Promise((r) => api.listen(0, "127.0.0.1", r));
    const p = spawn("node", [SERVER_PATH], { env: { ...process.env, DFP_API_KEY: "test_dummy_key", DFP_API_URL: `http://127.0.0.1:${api.address().port}` }, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (c) => (out += c.toString()));
    const waitFor = async (id) => {
      for (let i = 0; i < 100; i++) {
        const hit = parseResponses(out).find((r) => r.id === id);
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 100));
      }
      return undefined;
    };
    try {
      sendJsonRpc(p, 0, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test-runner", version: "1.0.0" } });
      await waitFor(0);
      sendJsonRpc(p, 1, "tools/call", { name: toolName, arguments: args });
      return JSON.stringify((await waitFor(1)) ?? {});
    } finally {
      p.kill();
      api.close();
    }
  };
  const json = (res, body, status = 200) => { res.statusCode = status; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(body)); };
  const dealArgs = { "purchase-price": 1000000, units: 10, "monthly-income": 10000 };

  const html503 = await callMock((res) => { res.statusCode = 503; res.setHeader("content-type", "text/html"); res.end("<!DOCTYPE html><html>down</html>"); }, "score_deal", dealArgs);
  assert(html503.includes("DFP API unavailable (status 503)") && !html503.includes("DOCTYPE") && !/not valid JSON/i.test(html503), "an HTML 503 page reads as 'unavailable (status 503)', not a JSON parse error");
  const dropped = await callMock((res) => { res.socket.destroy(); }, "score_deal", dealArgs);
  assert(dropped.includes("DFP API unavailable (network error)"), "a dropped connection reads as 'unavailable (network error)'");
  const cutBody = await callMock((res) => { res.statusCode = 200; res.setHeader("content-type", "application/json"); res.setHeader("content-length", "500"); res.write("{"); setTimeout(() => res.socket.destroy(), 20); }, "score_deal", dealArgs);
  assert(cutBody.includes("DFP API unavailable") && !cutBody.includes("TypeError"), "a connection lost while reading the body reads as 'unavailable', not a raw TypeError");
  const objErr = await callMock((res) => json(res, { success: false, error: { code: "x", detail: 1 } }, 400), "score_deal", dealArgs);
  assert(!objErr.includes("[object Object]"), "an error object without a message is not printed as [object Object]");

  const withheldMsg = "No operating expenses were provided, so NOI is withheld.";
  const wScore = await callMock((res) => json(res, { success: true, data: { "dfp-score": { score: null, band: null }, "key-metrics": {}, withheld: { reason: "expenses-not-provided", message: withheldMsg } } }), "score_deal", dealArgs);
  assert(wScore.includes("**Withheld:** " + withheldMsg), "score_deal prints the API's withheld message");
  const wAnalyze = await callMock((res) => json(res, { success: true, data: { "dfp-score": {}, metrics: {}, financials: {}, "max-offer": {}, withheld: { reason: "expenses-not-provided", message: withheldMsg } } }), "analyze_deal", dealArgs);
  assert(wAnalyze.includes("**Withheld:** " + withheldMsg), "analyze_deal prints the API's withheld message");
  const rcArgs = { "monthly-income": 10000, units: 10, targets: { "cap-rate": 7 } };
  const wRc = await callMock((res) => json(res, { success: true, data: { "max-prices": { by_cap_rate: null }, "binding-constraint": null, "max-offer-price": null, reason: "expenses-not-provided", withheld: { reason: "expenses-not-provided", message: withheldMsg } } }), "reverse_calc", rcArgs);
  assert(wRc.includes("**Withheld:** " + withheldMsg) && wRc.includes("| cap_rate | Withheld |") && !wRc.includes("Unsolvable") && !wRc.includes("Binding constraint"), "reverse_calc shows Withheld, not Unsolvable or a null binding constraint");
  const zeroRc = await callMock((res) => json(res, { success: true, data: { "max-prices": { by_cap_rate: 0 }, "binding-constraint": "cap-rate", "max-offer-price": 0 } }), "reverse_calc", rcArgs);
  assert(zeroRc.includes("| cap_rate | No price works |") && zeroRc.includes("## Max Offer Price: No price works") && !zeroRc.includes("Unsolvable"), "reverse_calc treats a $0 max price like analyze_deal does: No price works, not Unsolvable");

  const negRc = await callMock((res) => json(res, { success: true, data: { "max-prices": { by_cap_rate: -250000 }, "binding-constraint": "cap-rate", "max-offer-price": -250000 } }), "reverse_calc", rcArgs);
  assert(negRc.includes("## Max Offer Price: No price works") && negRc.includes("| cap_rate | No price works |") && !negRc.includes("$-"), "reverse_calc says No price works for a negative price, never $-250,000");

  assert(wRc.includes("## Max Offer Price: Withheld") && !wRc.includes("## Max Offer Price: N/A"), "reverse_calc heading says Withheld, not N/A, when the price is withheld");

  let sentBody = "";
  const mkt = { success: true, data: { address: "x", "flood-zone": {}, "neighborhood-income": {}, "job-growth": {} } };
  await callMock((res, body) => { sentBody = body; json(res, mkt); }, "market_data", { address: "100012 Main St, Springfield, IL", zip: "10001" });
  assert(JSON.parse(sentBody).address === "100012 Main St, Springfield, IL 10001", "market_data appends a ZIP that only appears inside a longer number");
  await callMock((res, body) => { sentBody = body; json(res, mkt); }, "market_data", { address: "5 Main St, New York, NY 10001", zip: "10001" });
  assert(JSON.parse(sentBody).address === "5 Main St, New York, NY 10001", "market_data does not repeat a ZIP already in the address");

  const html200 = await callMock((res) => { res.statusCode = 200; res.setHeader("content-type", "text/html"); res.end("<html>login</html>"); }, "score_deal", dealArgs);
  assert(html200.includes("is not JSON (status 200)") && !html200.includes("unavailable"), "a non-JSON 200 is reported as a changed response, not an outage");

  const noPrice = await callMock((res) => json(res, { success: true, data: { "dfp-score": {}, metrics: {}, financials: {}, "max-offer": { "binding-price": 0, "binding-key": "dscr", metrics: { dscr: { label: "DSCR", threshold: "1.25x", "max-price": 0, note: "Fails DSCR at any price" } } } } }), "analyze_deal", dealArgs);
  assert(noPrice.includes("**No price works**") && noPrice.includes("Fails DSCR at any price"), "analyze_deal says when no price passes");

  const missingPrice = await callMock((res) => json(res, { success: true, data: { "dfp-score": {}, metrics: {}, financials: {}, "max-offer": { "binding-price": 900000, "binding-key": "dscr", metrics: { dscr: { label: "DSCR", threshold: "1.25x" } } } } }), "analyze_deal", dealArgs);
  assert(missingPrice.includes("| DSCR (1.25x) | N/A |") && !missingPrice.includes("| DSCR (1.25x) | No price works |"), "analyze_deal shows a missing max price as N/A, not No price works");

  // Clean up
  proc.kill();

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error("Test runner error:", err);
  process.exit(1);
});
