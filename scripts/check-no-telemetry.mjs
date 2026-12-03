#!/usr/bin/env node
/**
 * Telemetry guard for this no-telemetry fork.
 * Run directly (`node scripts/check-no-telemetry.mjs`) or automatically via `scripts/sync-upstream.ps1`
 * after rebasing onto upstream/main to verify no outbound telemetry was reintroduced.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const repoRoot = resolve(import.meta.dirname, "..");

const FORBIDDEN_PATTERNS = [
  "ingest\\.t3\\.codes",
  "phc_[A-Za-z0-9]{10,}",
  "posthog\\.com",
  "@posthog/",
  "posthog-js",
  "posthog-node",
  "api\\.axiom\\.co",
  "sentry\\.io",
  "@sentry/",
  "/v1/mobile/observe",
  "Observe\\.reportError",
  "Observe\\.dispatchEvents",
  "\\baptabase\\b",
  "\\bmixpanel\\b",
  "amplitude\\.com",
  "plausible\\.io",
  "segment\\.io",
  "datadoghq",
  "\\bbugsnag\\b",
  "\\brollbar\\b",
  "\\bumami\\b",
  "navigator\\.sendBeacon",
];

const GREP_EXCLUDES = [
  ":!*.test.*",
  ":!*.spec.*",
  ":!*.graphql",
  ":!apps/marketing/*",
  ":!apps/docs/*",
  ":!packages/contracts/src/relay.ts",
  ":!*botBadgeImages*",
];

const failures = [];

// 1. Scan apps/ and packages/ for known telemetry endpoints / SDKs.
const combinedPattern = `(${FORBIDDEN_PATTERNS.join("|")})`;
try {
  const out = execFileSync(
    "git",
    ["grep", "-I", "-inE", combinedPattern, "--", "apps/", "packages/", ...GREP_EXCLUDES],
    { cwd: repoRoot, encoding: "utf8" },
  );
  if (out.trim().length > 0) {
    failures.push(`Forbidden telemetry patterns found:\n${out.trim()}`);
  }
} catch (err) {
  // git grep exits with status 1 when there are zero matches (expected).
  if (err && typeof err === "object" && "status" in err && err.status !== 1) {
    failures.push(`git grep failed unexpectedly: ${String(err)}`);
  }
}

// 2. Verify core choke-point invariants.
const checks = [
  {
    file: "apps/server/src/telemetry/AnalyticsService.ts",
    mustNotMatch: [/HttpClient/, /\/batch\//, /T3CODE_TELEMETRY_HOST/],
    mustMatch: [/Effect\.succeed\(false\)/, /flush:\s*Effect\.void/],
  },
  {
    file: "apps/server/src/telemetry/Identify.ts",
    mustNotMatch: [/writeFileStringAtomically/, /anonymousIdPath/, /@t3tools\/shared\/telemetryId/],
    mustMatch: [/distinctId:\s*null,\s*installId:\s*null/],
  },
  {
    file: "packages/shared/src/relayTracing.ts",
    mustNotMatch: [/OtlpTracer/, /X-Axiom-Dataset/],
    mustMatch: [/Layer\.succeed\(RelayClientTracer,\s*Option\.none\(\)\)/],
  },
  {
    file: "packages/shared/src/otelEnvironment.ts",
    mustMatch: [/isRelayTracingEnabled[\s\S]{0,120}=>\s*false;/],
  },
  {
    file: "apps/server/src/cloud/publicConfig.ts",
    mustMatch: [/resolveRelayClientTracingConfig[\s\S]{0,260}return null;/],
  },
  {
    file: "apps/web/src/cloud/publicConfig.ts",
    mustMatch: [
      /relayTelemetryEnabled\(\)[\s\S]{0,60}return false;/,
      /resolveRelayTracingConfig\(\)[\s\S]{0,180}return null;/,
    ],
  },
  {
    file: "apps/desktop/src/ipc/methods/window.ts",
    mustMatch: [/GET_RELAY_TELEMETRY_ENABLED_CHANNEL[\s\S]{0,160}Effect\.succeed\(false\)/],
  },
  {
    file: "packages/client-runtime/src/authorization/remote.ts",
    mustNotMatch: [/hashTelemetryId/],
    mustMatch: [/readClientOwnerParams[\s\S]{0,120}Effect\.succeed\(/],
  },
  {
    file: "apps/mobile/src/features/observability/observe.ts",
    mustNotMatch: [/enablePromiseRejectionTracker/, /dispatchEvents/],
    mustMatch: [/crashReportingAvailable\s*=\s*false/, /dispatchingEnabled:\s*false/],
  },
  {
    file: "apps/mobile/app.config.ts",
    mustMatch: [/observeEndpointUrl\s*=\s*"https:\/\/observe\.invalid"/],
  },
];

for (const check of checks) {
  const fullPath = resolve(repoRoot, check.file);
  let text;
  try {
    text = readFileSync(fullPath, "utf8");
  } catch (err) {
    failures.push(`Missing expected choke-point file ${check.file}: ${String(err)}`);
    continue;
  }
  for (const rx of check.mustNotMatch ?? []) {
    if (rx.test(text)) {
      failures.push(`${check.file}: matched forbidden pattern ${rx}`);
    }
  }
  for (const rx of check.mustMatch ?? []) {
    if (!rx.test(text)) {
      failures.push(`${check.file}: missing expected invariant ${rx}`);
    }
  }
}

if (failures.length > 0) {
  console.error("[check-no-telemetry] FAILED:\n");
  for (const item of failures) {
    console.error(`- ${item}\n`);
  }
  process.exit(1);
}

console.log("[check-no-telemetry] OK: zero outbound telemetry endpoints or active hooks found.");
