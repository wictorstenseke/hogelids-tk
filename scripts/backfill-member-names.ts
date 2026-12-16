/**
 * Fills the member name list and repairs old ladder rows.
 *
 * Member profiles (users/{uid}: e-mail, phone, role) are readable only by
 * their owner and by admins. What other members see is memberNames/{uid},
 * holding displayName only. New sign-ups and name changes write that entry
 * themselves; members who signed up before the change need it created:
 *   1. for every profile, create or correct memberNames/{uid}
 *   2. for every ladder, fill a participant's empty name from their profile —
 *      and, in an active ladder only, an empty phone — because the ladder page
 *      can no longer fall back to reading the profile
 * The decisions live in src/lib/memberNamesBackfill.ts (tested).
 *
 * Safe to re-run: it only writes what is missing or out of date.
 *
 * Output is counts only — never names, numbers or document contents.
 *
 * Auth: requires GOOGLE_APPLICATION_CREDENTIALS env pointing at a service
 * account JSON, OR `gcloud auth application-default login`.
 *
 * Dry run (default, no writes):
 *   npm run backfill:member-names                          # prod
 *   FIREBASE_PROJECT_ID=hogelids-tk-dev npm run backfill:member-names
 *
 * Apply changes:
 *   npm run backfill:member-names -- --apply               # prod
 *   FIREBASE_PROJECT_ID=hogelids-tk-dev npm run backfill:member-names -- --apply
 */
import { readFileSync, existsSync } from 'node:fs'
import {
  initializeApp,
  applicationDefault,
  cert,
  getApps,
} from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import {
  planLadderSnapshotRepair,
  planMemberNameEntry,
} from '../src/lib/memberNamesBackfill'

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
    `[member-names] project ${PROJECT_ID} — ${APPLY ? 'APPLY (writing)' : 'DRY RUN (no writes)'}`
  )

  const [users, memberNames, ladders] = await Promise.all([
    db.collection('users').get(),
    db.collection('memberNames').get(),
    db.collection('ladders').get(),
  ])

  const profilesByUid = new Map<string, Record<string, unknown>>()
  for (const docSnap of users.docs) {
    profilesByUid.set(docSnap.id, docSnap.data())
  }
  const entriesByUid = new Map<string, Record<string, unknown>>()
  for (const docSnap of memberNames.docs) {
    entriesByUid.set(docSnap.id, docSnap.data())
  }

  let batch = db.batch()
  let pending = 0
  async function flushIfFull() {
    if (pending < BATCH_SIZE) return
    await batch.commit()
    batch = db.batch()
    pending = 0
  }

  let entriesToWrite = 0
  let profilesWithoutUsableName = 0
  for (const [uid, profile] of profilesByUid) {
    const displayName = profile['displayName']
    if (
      typeof displayName !== 'string' ||
      !displayName.trim() ||
      displayName.includes('@')
    ) {
      profilesWithoutUsableName += 1
    }
    const plan = planMemberNameEntry(profile, entriesByUid.get(uid))
    if (!plan) continue
    entriesToWrite += 1
    if (APPLY) {
      // set() without merge: the entry must hold the name and nothing else.
      batch.set(db.collection('memberNames').doc(uid), plan)
      pending += 1
      await flushIfFull()
    }
  }

  let laddersToChange = 0
  let namesFilled = 0
  let phonesFilled = 0
  for (const docSnap of ladders.docs) {
    const plan = planLadderSnapshotRepair(docSnap.data(), profilesByUid)
    if (!plan) continue
    laddersToChange += 1
    namesFilled += plan.namesFilled
    phonesFilled += plan.phonesFilled
    if (APPLY) {
      batch.update(docSnap.ref, { participants: plan.participants })
      pending += 1
      await flushIfFull()
    }
  }

  if (APPLY && pending > 0) {
    await batch.commit()
  }

  const verb = APPLY ? 'written' : 'to write'
  console.log(
    `[member-names] profiles: ${profilesByUid.size} scanned, ${entriesToWrite} name entries ${verb}, ${profilesWithoutUsableName} without a usable name (skipped)`
  )
  console.log(
    `[member-names] ladders: ${ladders.size} scanned, ${laddersToChange} ${APPLY ? 'updated' : 'to change'}, ${namesFilled} names filled, ${phonesFilled} phones filled`
  )
  if (!APPLY && entriesToWrite + laddersToChange > 0) {
    console.log(
      '[member-names] re-run with `-- --apply` to write these changes.'
    )
  }
}

main().catch((err) => {
  // Only the message: an error object could carry document data.
  console.error(
    '[member-names] failed:',
    err instanceof Error ? err.message : 'unknown error'
  )
  process.exit(1)
})
