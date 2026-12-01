#!/usr/bin/env node
/*
 * Dependency audit gate (Lab 2, G3.6).
 *
 * Fails when production dependencies have a high or critical advisory,
 * unless that advisory is listed in audit/accepted-advisories.json with a
 * reason, an owner, a register finding and an expiry date that hasn't
 * passed. On its expiry date an entry stops counting, and the advisory
 * fails the gate again.
 *
 * Why this threshold: production dependencies are what Vercel ships and what
 * handles customer data. Dev dependencies (lint, test, build tooling) run only
 * on developer machines and in CI, so they are reported in the full audit
 * output but don't block. Moderate and low advisories are left to Dependabot's
 * weekly updates, so the gate stays meaningful instead of always red.
 *
 * No dependencies: Node's standard library and npm's own `npm audit`.
 *
 *   node scripts/audit-gate.mjs                       # runs npm audit --omit=dev --json
 *   node scripts/audit-gate.mjs --report prod.json    # uses a saved report instead
 *   node scripts/audit-gate.mjs --out gate.txt        # also writes the summary to a file
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const BLOCKING_SEVERITIES = ["high", "critical"];
const GHSA = /^GHSA(-[23456789cfghjmpqrvwx]{4}){3}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Every advisory in an `npm audit --json` report, one entry per GHSA id. */
export function advisoriesFrom(report) {
  if (!report || typeof report !== "object" || report.error || !report.vulnerabilities) {
    throw new Error(`npm audit didn't return a report: ${JSON.stringify(report?.error ?? report).slice(0, 300)}`);
  }
  const byId = new Map();
  for (const vuln of Object.values(report.vulnerabilities)) {
    for (const via of vuln.via ?? []) {
      if (typeof via !== "object" || !via.url) continue; // a string means "through another package"
      const id = via.url.split("/").pop();
      const seen = byId.get(id);
      if (seen) {
        if (!seen.packages.includes(via.name)) seen.packages.push(via.name);
      } else {
        byId.set(id, { id, severity: via.severity, title: via.title, url: via.url, packages: [via.name], range: via.range });
      }
    }
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/** Problems with an accepted-advisories entry; an empty list means it's valid. */
export function entryProblems(entry) {
  const problems = [];
  if (!GHSA.test(entry?.id ?? "")) problems.push("id must be a GHSA id");
  if (!entry?.package) problems.push("package is missing");
  if (!entry?.reason || entry.reason.trim().length < 20) problems.push("reason must say why (20+ characters)");
  if (!/^@[A-Za-z0-9-]+$/.test(entry?.owner ?? "")) problems.push("owner must be a GitHub @handle");
  if (!entry?.finding) problems.push("finding must name the register entry");
  if (!DATE.test(entry?.expires ?? "") || Number.isNaN(Date.parse(`${entry.expires}T00:00:00Z`))) {
    problems.push("expires must be a date, YYYY-MM-DD");
  }
  return problems;
}

/**
 * Decide the gate. `today` is a YYYY-MM-DD string (UTC).
 * An entry counts while today < expires.
 */
export function evaluate(report, acceptedFile, today) {
  const entries = acceptedFile?.accepted ?? [];
  const invalid = entries
    .map((entry) => ({ entry, problems: entryProblems(entry) }))
    .filter((x) => x.problems.length > 0);
  const active = new Map(
    entries.filter((e) => entryProblems(e).length === 0 && today < e.expires).map((e) => [e.id, e]),
  );
  const expired = entries.filter((e) => entryProblems(e).length === 0 && today >= e.expires);

  const advisories = advisoriesFrom(report);
  const serious = advisories.filter((a) => BLOCKING_SEVERITIES.includes(a.severity));
  const blocking = serious.filter((a) => !active.has(a.id));
  const accepted = serious.filter((a) => active.has(a.id)).map((a) => ({ ...a, entry: active.get(a.id) }));
  const present = new Set(advisories.map((a) => a.id));
  const unused = entries.filter((e) => !present.has(e.id));

  return {
    pass: blocking.length === 0 && invalid.length === 0,
    counts: report.metadata?.vulnerabilities ?? {},
    advisories,
    blocking,
    accepted,
    expired,
    invalid,
    unused,
  };
}

export function summary(result, { today, source }) {
  const lines = [];
  lines.push(`# Dependency audit gate, ${today} (UTC)`);
  lines.push(`Source: ${source}`);
  lines.push(`Blocks on: ${BLOCKING_SEVERITIES.join(" and ")} advisories in production dependencies (npm audit --omit=dev)`);
  lines.push(`Packages with advisories, by severity: ${JSON.stringify(result.counts)}`);
  lines.push("");
  const row = (a) => `- ${a.id} [${a.severity}] ${a.packages.join(", ")} ${a.range ?? ""}: ${a.title} (${a.url})`;
  lines.push(`Blocking (${result.blocking.length}):`);
  lines.push(...(result.blocking.length ? result.blocking.map(row) : ["- none"]));
  lines.push(`Accepted, still in force (${result.accepted.length}):`);
  lines.push(
    ...(result.accepted.length
      ? result.accepted.map((a) => `${row(a)}\n  accepted by ${a.entry.owner} until ${a.entry.expires} (${a.entry.finding}): ${a.entry.reason}`)
      : ["- none"]),
  );
  const other = result.advisories.filter((a) => !BLOCKING_SEVERITIES.includes(a.severity));
  lines.push(`Below the threshold, not blocking (${other.length}):`);
  lines.push(...(other.length ? other.map(row) : ["- none"]));
  if (result.expired.length) {
    lines.push(`Expired acceptances, no longer counted (${result.expired.length}):`);
    lines.push(...result.expired.map((e) => `- ${e.id} ${e.package}: expired ${e.expires} (${e.finding}, ${e.owner})`));
  }
  if (result.invalid.length) {
    lines.push(`Invalid entries in audit/accepted-advisories.json (${result.invalid.length}), the gate fails:`);
    lines.push(...result.invalid.map((x) => `- ${x.entry?.id ?? "(no id)"}: ${x.problems.join("; ")}`));
  }
  if (result.unused.length) {
    lines.push(`Listed but no longer reported; remove them (${result.unused.length}):`);
    lines.push(...result.unused.map((e) => `- ${e.id} ${e.package} (${e.finding})`));
  }
  lines.push("");
  lines.push(result.pass ? "RESULT: PASS" : "RESULT: FAIL");
  return lines.join("\n") + "\n";
}

function runNpmAudit() {
  try {
    return execFileSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  } catch (e) {
    // npm audit exits 1 when it finds anything; the report is still on stdout.
    if (e.stdout) return e.stdout;
    throw e;
  }
}

function main(argv) {
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i === -1 ? undefined : argv[i + 1];
  };
  const reportPath = arg("--report");
  const outPath = arg("--out");
  const acceptedPath = arg("--accepted") ?? "audit/accepted-advisories.json";
  const today = new Date().toISOString().slice(0, 10);

  const report = JSON.parse(reportPath ? readFileSync(reportPath, "utf8") : runNpmAudit());
  const accepted = JSON.parse(readFileSync(acceptedPath, "utf8"));
  const result = evaluate(report, accepted, today);
  const text = summary(result, { today, source: reportPath ?? "npm audit --omit=dev --json" });
  process.stdout.write(text);
  if (outPath) writeFileSync(outPath, text);
  process.exitCode = result.pass ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    // Fail closed: no report means no pass.
    console.error(`RESULT: FAIL (${e.message})`);
    process.exitCode = 1;
  }
}
