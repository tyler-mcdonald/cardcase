/**
 * Runs the dependency-cruiser layering check on the given paths (`src` from the
 * `depcruise` script, the staged files from lint-staged).
 *
 * Wraps dependency-cruiser's API instead of calling its `depcruise` CLI because the
 * CLI exits successfully when it checks no modules at all. That happens silently when
 * it can't parse TypeScript, e.g. on a TypeScript version it doesn't support, so the
 * check would pass without checking anything. This script fails in that case and
 * otherwise reports and exits like the CLI with `--output-type err-long`.
 */
import { cruise, format } from "dependency-cruiser";
import extractDepcruiseOptions from "dependency-cruiser/config-utl/extract-depcruise-options";
import extractTSConfig from "dependency-cruiser/config-utl/extract-ts-config";

/** Cruises the given paths with the project's dependency-cruiser config. */
async function cruisePaths(paths) {
  const options = await extractDepcruiseOptions("./.dependency-cruiser.cjs");
  const tsConfig = extractTSConfig(options.tsConfig.fileName);
  const { output } = await cruise(paths, options, {}, { tsConfig });
  return output;
}

/** Reports a cruise result and returns its exit code, failing when no modules were checked. */
async function report(result) {
  if (result.summary.totalCruised === 0) {
    console.error("depcruise: no modules were checked");
    return 1;
  }
  const { output, exitCode } = await format(result, {
    outputType: "err-long",
  });
  process.stdout.write(output);
  return exitCode;
}

process.exitCode = await report(await cruisePaths(process.argv.slice(2)));
