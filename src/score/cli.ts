import { hasSavedRun, SETS } from './status.ts'

for (const set of SETS) {
  if (hasSavedRun(process.cwd(), set)) {
    console.error(`${set}: a saved run exists but scoring is not built yet`)
    process.exitCode = 1
  } else {
    console.log(`${set}: not run`)
  }
}
