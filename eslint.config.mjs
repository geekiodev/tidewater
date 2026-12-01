import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/*
 * Backstop for unowned paths (Lab 12). CODEOWNERS only requires review for
 * owned paths, so an unowned file (a page, a component) could otherwise
 * reach the Supabase secret key, which bypasses RLS, and merge on CI alone.
 * These rules make that fail lint, and CI. This file is itself owned, so
 * loosening them needs the owner's approval.
 */

// The only files allowed to import the RLS-bypassing admin client. All are
// in owned paths. Add a file here only with the owner's review.
const ADMIN_CLIENT_IMPORTERS = [
  "src/app/api/clients/[[]id]/brief/route.ts",
  "src/app/api/health/route.ts",
  "src/lib/rate-limit.ts",
  "src/lib/billing/supabase-store.ts",
];

const ADMIN_MESSAGE =
  "createAdminClient bypasses RLS with the Supabase secret key. Only the files in ADMIN_CLIENT_IMPORTERS (eslint.config.mjs, owned) may import it.";

const restrictSupabaseJs = {
  name: "@supabase/supabase-js",
  message: "Build Supabase clients only in src/lib/supabase/ (the user client in server.ts, the admin client in admin.ts).",
};
const restrictServiceEnv = {
  name: "@/lib/env",
  importNames: ["supabaseServiceEnv"],
  message: "The Supabase secret key is read only in src/lib/supabase/admin.ts.",
};
const restrictAdmin = { name: "@/lib/supabase/admin", message: ADMIN_MESSAGE };
const restrictAdminRelative = { group: ["**/supabase/admin", "**/supabase/admin.ts"], message: ADMIN_MESSAGE };

const secretKeySyntax = [
  {
    selector: "MemberExpression[object.object.name='process'][object.property.name='env'][property.name='SUPABASE_SECRET_KEY']",
    message: "Read the Supabase secret key only through supabaseServiceEnv() in src/lib/supabase/admin.ts.",
  },
  {
    selector: "MemberExpression[object.object.name='process'][object.property.name='env'][property.value='SUPABASE_SECRET_KEY']",
    message: "Read the Supabase secret key only through supabaseServiceEnv() in src/lib/supabase/admin.ts.",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    // An inline `eslint-disable` comment in an unowned file would switch the
    // rules below off without touching an owned file, so inline config is
    // ignored (and reported) everywhere.
    linterOptions: { noInlineConfig: true },
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: [restrictAdmin, restrictSupabaseJs, restrictServiceEnv], patterns: [restrictAdminRelative] },
      ],
      "no-restricted-syntax": ["error", ...secretKeySyntax],
    },
  },
  {
    files: ADMIN_CLIENT_IMPORTERS,
    rules: {
      "no-restricted-imports": ["error", { paths: [restrictSupabaseJs, restrictServiceEnv] }],
    },
  },
  {
    files: ["src/lib/supabase/**"],
    rules: { "no-restricted-imports": "off" },
  },
]);

export default eslintConfig;
