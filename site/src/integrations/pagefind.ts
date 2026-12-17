import path from "node:path";
import { fileURLToPath } from "node:url";

import type { AstroIntegration } from "astro";
import * as pagefind from "pagefind";

function check<T extends { errors: string[] }>(response: T): T {
  if (response.errors.length > 0) {
    throw new Error(`pagefind: ${response.errors.join("\n")}`);
  }
  return response;
}

/**
 * Build the Pagefind index.
 */
export default function pagefindIntegration(): AstroIntegration {
  return {
    name: "pagefind",
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        const out = fileURLToPath(dir);
        try {
          // Index words as they are, without stemming.
          // With stemming, partial words like "derivatio" do not find "derivation".
          // Pagefind has no option to turn stemming off.
          // "zz" is a language without a stemmer, so it has this effect.
          const { index } = check(
            await pagefind.createIndex({ forceLanguage: "zz" }),
          );
          if (!index) throw new Error("pagefind: no index");
          const { page_count } = check(await index.addDirectory({ path: out }));
          check(
            await index.writeFiles({ outputPath: path.join(out, "pagefind") }),
          );
          logger.info(`indexed ${page_count} site pages`);
        } finally {
          await pagefind.close();
        }
      },
    },
  };
}
