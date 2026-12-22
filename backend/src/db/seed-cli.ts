import { runSeedFromEnv } from './seed.js';

runSeedFromEnv()
  .then((summary) => {
    console.log(
      `Seeded ${summary.studentCount} students, ${summary.groupCount} groups, ${summary.assignmentCount} assignments and ${summary.confirmationCount} confirmations.`,
    );
    console.log(`Professor sign in: ${summary.adminEmail}`);
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
