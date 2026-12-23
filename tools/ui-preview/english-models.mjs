// The image models of the English layout check's parts (#733). They belong to the service, not to a board, so
// the parts of a share, on one service, would see each other's: a model one adds takes away another's «add a
// model first». Each part walks with those its own setup added, as its readings check has them, whatever
// shares its service. `file` is the sandbox's image-models.json, which the service reads each time.
import { readFile, rm, writeFile } from 'node:fs/promises'

// Runs a part's setup on a service with no models; what it added, or null.
export async function ownModels(file, setUp) {
  await rm(file, { force: true })
  await setUp()
  return readFile(file, 'utf8').catch(() => null)
}

export const putModels = (file, saved) => saved === null ? rm(file, { force: true }) : writeFile(file, saved, { mode: 0o600 })
