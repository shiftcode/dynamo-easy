import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

/*
 * publishes the generated docs (dist/docs) to the gh-pages branch.
 * runs in the GitHub Actions release job (see .github/workflows/main.yml), only for pushes to master.
 */

const DOCS_DIR = 'dist/docs'

const info = {
  GITHUB_REF: process.env.GITHUB_REF,
  GITHUB_EVENT_NAME: process.env.GITHUB_EVENT_NAME,
}
console.log(`running on ${JSON.stringify(info)}`)

if (info.GITHUB_REF === 'refs/heads/master' && info.GITHUB_EVENT_NAME === 'push') {
  const ghToken = process.env.GH_TOKEN || process.env.GITHUB_TOKEN
  if (!ghToken) {
    throw new Error('neither GH_TOKEN nor GITHUB_TOKEN is set, cannot push to gh-pages')
  }

  const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
  const repoUrl = typeof pkg.repository === 'object' ? pkg.repository.url : pkg.repository
  if (!repoUrl) {
    throw new Error('URL does not exist in repository section')
  }

  const { host, pathname } = new URL(repoUrl)
  const pushUrl = `https://x-access-token:${ghToken}@${host}${pathname}`

  const git = (...args) => execFileSync('git', args, { cwd: DOCS_DIR, stdio: 'inherit' })

  console.log('Deploying docs!!!')
  writeFileSync(`${DOCS_DIR}/.nojekyll`, '')
  git('init')
  git('add', '.')
  git('config', 'user.name', 'Michael Wittwer')
  git('config', 'user.email', 'michael.wittwer@shiftcode.ch')
  git('commit', '-m', 'docs(docs): update gh-pages')
  try {
    execFileSync('git', ['push', '--force', '--quiet', pushUrl, 'HEAD:gh-pages'], { cwd: DOCS_DIR, stdio: 'pipe' })
  } catch (err) {
    // do not rethrow or attach the original error: its message contains the push url including the token
    const stderr = String(err.stderr ?? '').replaceAll(ghToken, '***')
    // eslint-disable-next-line preserve-caught-error -- the cause would leak the token
    throw new Error(`git push to gh-pages failed (exit code ${err.status})\n${stderr}`)
  }
  console.log('Docs deployed!!')
} else {
  console.log('Not a push to master -> skipping docs deployment')
}
