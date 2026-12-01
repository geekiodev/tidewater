import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Lab 12 backstop: unowned paths merge on CI alone, so lint must stop them
 * reaching the RLS-bypassing admin client or the Supabase secret key.
 * Each case lints a small source snippet as if it lived at the given path,
 * using the repo's real eslint.config.mjs.
 */

let eslint: ESLint;

beforeAll(() => {
  eslint = new ESLint({ cwd: process.cwd() });
});

async function ruleIds(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.map((m) => m.ruleId);
}

const ADMIN_IMPORT = 'import { createAdminClient } from "@/lib/supabase/admin";\nexport const c = createAdminClient;\n';

describe("lint guard for unowned paths", () => {
  it("fails an unowned page that imports the admin client", async () => {
    expect(await ruleIds("src/app/(app)/clients/page.tsx", ADMIN_IMPORT)).toContain("no-restricted-imports");
  });

  it("fails an unowned component that imports it by a relative path", async () => {
    const code = 'import { createAdminClient } from "../lib/supabase/admin";\nexport const c = createAdminClient;\n';
    expect(await ruleIds("src/components/widget.tsx", code)).toContain("no-restricted-imports");
  });

  it("can't be switched off with an inline eslint-disable comment", async () => {
    const code = `// eslint-disable-next-line no-restricted-imports\n${ADMIN_IMPORT}`;
    expect(await ruleIds("src/app/page.tsx", code)).toContain("no-restricted-imports");
  });

  it("fails an unowned file that builds its own client with supabase-js", async () => {
    const code = 'import { createClient } from "@supabase/supabase-js";\nexport const c = createClient;\n';
    expect(await ruleIds("src/app/(app)/clients/[id]/page.tsx", code)).toContain("no-restricted-imports");
  });

  it("fails reading the secret key from process.env", async () => {
    const code = "export const k = process.env.SUPABASE_SECRET_KEY;\n";
    expect(await ruleIds("src/components/pagination.tsx", code)).toContain("no-restricted-syntax");
  });

  it("allows the owned files that need the admin client", async () => {
    expect(await ruleIds("src/lib/rate-limit.ts", ADMIN_IMPORT)).not.toContain("no-restricted-imports");
    expect(await ruleIds("src/app/api/clients/[id]/brief/route.ts", ADMIN_IMPORT)).not.toContain("no-restricted-imports");
  });

  it("doesn't let an allowed file read the secret key itself", async () => {
    const code = 'import { supabaseServiceEnv } from "@/lib/env";\nexport const k = supabaseServiceEnv;\n';
    expect(await ruleIds("src/lib/rate-limit.ts", code)).toContain("no-restricted-imports");
  });
}, 60_000);
