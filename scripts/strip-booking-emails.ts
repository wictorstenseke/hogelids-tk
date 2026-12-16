/**
 * Removes e-mail addresses from stored bookings.
 *
 * Bookings are publicly readable and no longer store an e-mail, but documents
 * written before that change still do. For every booking this script:
 *   1. deletes ownerEmail, unless it is one of the legacy import markers
 *      (imported@htk.se / migrated@htk.se) that the history UI filters on
 *   2. cuts ownerDisplayName, playerAName, playerBName and opponentDisplayName
 *      down to the part before the "@" when they contain one
 * The decision per booking lives in src/lib/bookingContactCleanup.ts (tested).
 *
 * Output is counts only — never names, addresses or document contents.
 *
 * Auth: requires GOOGLE_APPLICATION_CREDENTIALS env pointing at a service
 * account JSON, OR `gcloud auth application-default login`.
 *
 * Dry run (default, no writes):
 *   npm run backfill:strip-emails                          # prod
 *   FIREBASE_PROJECT_ID=hogelids-tk-dev npm run backfill:strip-emails
 *
 * Apply changes:
 *   npm run backfill:strip-emails -- --apply               # prod
 *   FIREBASE_PROJECT_ID=hogelids-tk-dev npm run backfill:strip-emails -- --apply
 */
import { readFileSync, existsSync } from 'node:fs'
import {
  initializeApp,
  applicationDefault,
  cert,
  getApps,
} from 'firebase-admin/app'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { planBookingContactCleanup } from '../src/lib/bookingContactCleanup'

const PROJECT_ID = process.env['FIREBASE_PROJECT_ID'] ?? 'hogelids-tk-prod'
const APPLY = process.argv.includes('--apply')
// Firestore allows at most 500 writes per batch.
const BATCH_SIZE = 400

function getCredential() {
  const keyPath = process.env['GOOGLE_APPLICATION_CREDENTIALS']
  if (keyPath && existsSync(keyPath)) {
    const json = JSON.parse(readFileSync(keyPath, 'utf8'))
    return cert(json)
  }
  return applicationDefault()
}

async function main() {
  if (getApps().length === 0) {
    initializeApp({
      credential: getCredential(),
      projectId: PROJECT_ID,
    })
  }
  const db = getFirestore()

  console.log(
    `[strip-emails] project ${PROJECT_ID} — ${APPLY ? 'APPLY (writing)' : 'DRY RUN (no writes)'}`
  )

  const snapshot = await db.collection('bookings').get()

  let scanned = 0
  let toChange = 0
  let emailsRemoved = 0
  let namesCut = 0
  let batch = db.batch()
  let pending = 0

  for (const docSnap of snapshot.docs) {
    scanned += 1
    const plan = planBookingContactCleanup(docSnap.data())
    if (!plan) continue

    toChange += 1
    if (plan.removeOwnerEmail) emailsRemoved += 1
    namesCut += Object.keys(plan.set).length

    if (APPLY) {
      batch.update(docSnap.ref, {
        ...plan.set,
        ...(plan.removeOwnerEmail ? { ownerEmail: FieldValue.delete() } : {}),
      })
      pending += 1
      if (pending === BATCH_SIZE) {
        await batch.commit()
        batch = db.batch()
        pending = 0
      }
    }
  }

  if (APPLY && pending > 0) {
    await batch.commit()
  }

  console.log(
    `[strip-emails] done — scanned ${scanned} bookings, ${toChange} ${APPLY ? 'updated' : 'to change'}, ${emailsRemoved} e-mails removed, ${namesCut} names cut`
  )
  if (!APPLY && toChange > 0) {
    console.log(
      '[strip-emails] re-run with `-- --apply` to write these changes.'
    )
  }
}

main().catch((err) => {
  // Only the message: an error object could carry document data.
  console.error(
    '[strip-emails] failed:',
    err instanceof Error ? err.message : 'unknown error'
  )
  process.exit(1)
})
