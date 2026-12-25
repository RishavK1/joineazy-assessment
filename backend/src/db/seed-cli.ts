import { formatSeedSummary, runSeedFromEnv } from './seed.js';

runSeedFromEnv()
  .then((summary) => {
    console.log(formatSeedSummary(summary));
    console.log(`Professor sign in: ${summary.professorEmail}`);
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
