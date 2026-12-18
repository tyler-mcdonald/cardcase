import { cruise, format } from "dependency-cruiser";
import extractDepcruiseOptions from "dependency-cruiser/config-utl/extract-depcruise-options";
import extractTSConfig from "dependency-cruiser/config-utl/extract-ts-config";

/** Cruises the given paths and fails on rule violations or when no modules were checked. */
async function main(paths) {
  const options = await extractDepcruiseOptions("./.dependency-cruiser.cjs");
  const tsConfig = extractTSConfig(options.tsConfig.fileName);
  const { output: result } = await cruise(paths, options, {}, { tsConfig });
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

process.exitCode = await main(process.argv.slice(2));
