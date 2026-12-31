// Waits until the live GitHub Pages site serves the build in dist/.
// "Published" from gh-pages only means the files reached the gh-pages branch;
// GitHub still has to build and publish them, and that can fail or be delayed.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'

const TIMEOUT_MS = 10 * 60 * 1000
const SITE_POLL_MS = 10 * 1000
const API_POLL_MS = 60 * 1000 // unauthenticated GitHub API allows 60 requests an hour

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const get = (url) => fetch(url, { signal: AbortSignal.timeout(10_000) })
const normalise = (text) => text.replace(/\r\n/g, '\n')

function fail(message) {
  console.error(`\n✗ ${message}`)
  process.exit(1)
}

const remote = git('remote', 'get-url', 'origin')
const match = remote.match(/github\.com[:/]([^/]+)\/(.+?)(?:\.git)?$/)
if (!match) fail(`origin is not a GitHub repo: ${remote}`)
const [, owner, repo] = match
const site = `https://${owner}.github.io/${repo}/`
const actions = `https://github.com/${owner}/${repo}/actions`

let files
let expected
try {
  files = readdirSync('dist', { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').replace(/^dist\//, ''))
  // sw.js lists every built file with its hash, so it identifies the build
  expected = normalise(readFileSync('dist/sw.js', 'utf8'))
} catch {
  fail('No build found in dist/. Run a deploy first.')
}

// The query string avoids GitHub's 10-minute cache
const live = (file) => get(`${site}${file}?check=${Date.now()}`)

async function siteIsUpdated() {
  try {
    const res = await live('sw.js')
    return res.ok && normalise(await res.text()) === expected
  } catch {
    return false
  }
}

async function pagesBuild(sha) {
  try {
    const res = await get(`https://api.github.com/repos/${owner}/${repo}/actions/runs?head_sha=${sha}`)
    if (!res.ok) return null
    return (await res.json()).workflow_runs[0] ?? null
  } catch {
    return null
  }
}

const sha = git('ls-remote', 'origin', 'refs/heads/gh-pages').split(/\s/)[0]
if (!sha) fail('There is no gh-pages branch on origin.')

console.log(`Waiting for ${site} to serve this build (up to ${TIMEOUT_MS / 60000} minutes)...`)
const start = Date.now()
let lastApiCheck = 0
let status = 'unknown'

while (!(await siteIsUpdated())) {
  if (Date.now() - lastApiCheck >= API_POLL_MS) {
    lastApiCheck = Date.now()
    const run = await pagesBuild(sha)
    if (run) {
      status = run.conclusion ?? run.status
      console.log(`  GitHub Pages build: ${status}`)
      if (run.status === 'completed' && run.conclusion !== 'success') {
        fail(`The GitHub Pages build ended with "${run.conclusion}". See ${run.html_url}`)
      }
    }
  }
  if (Date.now() - start >= TIMEOUT_MS) {
    fail(
      `The live site doesn't match dist/ yet (last build status: ${status}).\n` +
        `  Builds: ${actions}\n  GitHub status: https://www.githubstatus.com\n` +
        '  Run "pnpm check-deploy" to check again.',
    )
  }
  await sleep(SITE_POLL_MS)
}

// Retry, so that one network blip isn't reported as a missing file
async function isServed(file) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (attempt > 1) await sleep(2000)
    const res = await live(file).catch(() => null)
    if (res?.ok) return true
  }
  return false
}

const results = await Promise.all(files.map(async (file) => ((await isServed(file)) ? null : file)))
const missing = results.filter(Boolean)
if (missing.length) fail(`sw.js is updated, but these files are missing: ${missing.join(', ')}`)

console.log(`✓ Live: all ${files.length} files are being served at ${site}`)
