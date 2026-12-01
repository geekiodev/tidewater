import { describe, expect, it } from "vitest";
import { evaluate } from "../../scripts/audit-gate.mjs";

/**
 * The dependency audit gate (Lab 2): high and critical advisories in
 * production dependencies fail, unless accepted with an unexpired entry.
 */

const advisory = (id: string, name: string, severity: string) => ({
  source: 1,
  name,
  dependency: name,
  title: `${name} problem`,
  url: `https://github.com/advisories/${id}`,
  severity,
  range: "<9.9.9",
});

function report(...vias: ReturnType<typeof advisory>[]) {
  const vulnerabilities: Record<string, unknown> = {};
  for (const v of vias) {
    vulnerabilities[v.name] = { name: v.name, severity: v.severity, via: [v], effects: [], range: v.range };
  }
  return { auditReportVersion: 2, vulnerabilities, metadata: { vulnerabilities: {} } };
}

const HIGH = advisory("GHSA-35jh-r3h4-6jhm", "lodash", "high");
const CRITICAL = advisory("GHSA-ghv9-86vm-4v8m", "cross-spawn", "critical");
const MODERATE = advisory("GHSA-qxr8-q827-836c", "glob", "moderate");

const entry = (over: Record<string, string> = {}) => ({
  id: HIGH.url.split("/").pop(),
  package: "lodash",
  reason: "No fixed version yet; the vulnerable function isn't called",
  owner: "@geekiodev",
  finding: "DEPS-002",
  expires: "2026-12-15",
  ...over,
});

const TODAY = "2026-12-01";

describe("dependency audit gate", () => {
  it("passes with no advisories", () => {
    expect(evaluate(report(), { accepted: [] }, TODAY).pass).toBe(true);
  });

  it("doesn't block on moderate advisories", () => {
    const r = evaluate(report(MODERATE), { accepted: [] }, TODAY);
    expect(r.pass).toBe(true);
    expect(r.advisories).toHaveLength(1);
  });

  it("fails on high and on critical", () => {
    expect(evaluate(report(HIGH), { accepted: [] }, TODAY).pass).toBe(false);
    const r = evaluate(report(CRITICAL, MODERATE), { accepted: [] }, TODAY);
    expect(r.pass).toBe(false);
    expect(r.blocking.map((a: { id: string }) => a.id)).toEqual(["GHSA-ghv9-86vm-4v8m"]);
  });

  it("ignores an accepted advisory until its expiry date, then fails again", () => {
    const accepted = { accepted: [entry()] };
    expect(evaluate(report(HIGH), accepted, "2026-12-14").pass).toBe(true);
    const onExpiry = evaluate(report(HIGH), accepted, "2026-12-15");
    expect(onExpiry.pass).toBe(false);
    expect(onExpiry.expired).toHaveLength(1);
  });

  it("only ignores the listed id, not other advisories", () => {
    expect(evaluate(report(HIGH, CRITICAL), { accepted: [entry()] }, TODAY).pass).toBe(false);
  });

  it.each([
    ["no reason", { reason: "" }],
    ["no owner", { owner: "" }],
    ["no expiry", { expires: "" }],
    ["a bad date", { expires: "next month" }],
    ["no finding", { finding: "" }],
    ["a non-GHSA id", { id: "CVE-2021-23337" }],
  ])("fails when an entry has %s", (_label, over) => {
    const r = evaluate(report(HIGH), { accepted: [entry(over)] }, TODAY);
    expect(r.pass).toBe(false);
    expect(r.invalid).toHaveLength(1);
  });

  it("fails closed when npm audit returns an error instead of a report", () => {
    expect(() => evaluate({ error: { code: "ENOLOCK" } }, { accepted: [] }, TODAY)).toThrow(/didn't return a report/);
  });

  it("reports entries whose advisory is gone, so they can be removed", () => {
    const r = evaluate(report(), { accepted: [entry()] }, TODAY);
    expect(r.pass).toBe(true);
    expect(r.unused).toHaveLength(1);
  });
});
