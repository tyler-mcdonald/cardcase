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
