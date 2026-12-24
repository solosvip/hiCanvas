// The interface's walks (tools/ui-preview/walks.mjs, the manifest's `walk`) in Playwright's WebKit
// (#622, ADR 0025), each page with its own storage (tools/ui-preview/webkit-driver.mjs). Run as a
// script on a manifest; a check starts it with runWalk (ui-walk.mjs), or has its lane's program run it (webkit-lane.mjs).
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { launchWebKit } from '../webkit-page.mjs'
import { openWebKitDriver } from '../ui-preview/webkit-driver.mjs'
import { walks } from '../ui-preview/walks.mjs'

const here = fileURLToPath(import.meta.url)

// `kept`: a browser that stays open, whose pages the caller closes; else one opened for this walk alone.
export async function runWalkIn(file, kept) {
  const manifest = JSON.parse(await readFile(file, 'utf8')), browser = kept ?? await launchWebKit()
  try {
    const result = await walks[manifest.walk](manifest, ({ key: _key, ...options }) => openWebKitDriver(browser, options))
    await writeFile(manifest.result, JSON.stringify(result, null, 2))
    return result.ok ? 0 : 1
  } finally { if (!kept) await browser.close() }
}

if (process.argv[1] === here) process.exit(await runWalkIn(process.argv.at(-1)))
