/**
 * `npm run history:pull`: downloads the price history the daily GitHub Actions run uploads
 * (artifact "prices-db") and merges it into data/prices.db, keeping every local check.
 * Needs the GitHub CLI (`gh`) logged in to any account.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SqlitePriceHistory } from '../storage/SqlitePriceHistory'

const REPO = 'rolfymontufar/samsung-deals-uk'
const ARTIFACT = 'prices-db'
const historyPath = fileURLToPath(new URL('../../../data/prices.db', import.meta.url))

const gh = (...args: string[]) => execFileSync('gh', args, { encoding: 'utf8' }).trim()

function main() {
  const runId = gh('api', `repos/${REPO}/actions/artifacts?name=${ARTIFACT}&per_page=1`, '--jq', '.artifacts[0].workflow_run.id // empty')
  if (!runId) throw new Error(`No "${ARTIFACT}" artifact found in ${REPO} yet. Wait for a scheduled run, or start one from the Actions tab.`)

  const dir = mkdtempSync(join(tmpdir(), 'prices-db-'))
  try {
    gh('run', 'download', runId, '--repo', REPO, '--name', ARTIFACT, '--dir', dir)
    const downloaded = join(dir, 'prices.db')
    if (!existsSync(downloaded)) throw new Error(`The artifact from run ${runId} has no prices.db`)

    const local = new SqlitePriceHistory(historyPath)
    const added = local.mergeFrom(downloaded)
    local.close()
    console.log(`Merged run ${runId}: ${added} new checks added to ${historyPath}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
