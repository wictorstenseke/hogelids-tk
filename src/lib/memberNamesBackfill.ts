import { nameWithoutEmail } from './displayName'

// Decisions for scripts/backfill-member-names.ts, kept here so they are tested.

function usableName(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function usablePhone(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

/**
 * The memberNames/{uid} entry a profile should have, or null when nothing
 * needs writing. The entry must equal the profile name exactly (the rules
 * require it), so a profile whose name is an e-mail address gets no entry.
 */
export function planMemberNameEntry(
  profile: Record<string, unknown>,
  existing: Record<string, unknown> | undefined
): { displayName: string } | null {
  const displayName = usableName(profile['displayName'])
  if (!displayName || displayName.includes('@')) return null

  const upToDate =
    existing !== undefined &&
    existing['displayName'] === displayName &&
    Object.keys(existing).length === 1
  return upToDate ? null : { displayName }
}

export interface LadderSnapshotRepair {
  participants: Record<string, unknown>[]
  namesFilled: number
  phonesFilled: number
}

/**
 * Ladder rows carry a copy of each participant's name and phone. Rows written
 * before that copy existed relied on reading the profile, which other members
 * can no longer do. Fills an empty name from the profile, and an empty phone
 * in an active ladder only — a finished ladder has no use for phone numbers.
 * Returns null when the ladder needs no change.
 */
export function planLadderSnapshotRepair(
  ladder: Record<string, unknown>,
  profilesByUid: ReadonlyMap<string, Record<string, unknown>>
): LadderSnapshotRepair | null {
  const raw = ladder['participants']
  if (!Array.isArray(raw)) return null
  const isActive = ladder['status'] === 'active'

  let namesFilled = 0
  let phonesFilled = 0
  const participants = (raw as Record<string, unknown>[]).map((participant) => {
    const uid = participant['uid']
    const profile = typeof uid === 'string' ? profilesByUid.get(uid) : undefined
    if (!profile) return participant

    const next = { ...participant }
    const profileName = usableName(profile['displayName'])
    if (!usableName(participant['displayName']) && profileName) {
      next['displayName'] = nameWithoutEmail(profileName)
      namesFilled += 1
    }
    const profilePhone = usablePhone(profile['phone'])
    if (isActive && !usablePhone(participant['phone']) && profilePhone) {
      next['phone'] = profilePhone
      phonesFilled += 1
    }
    return next
  })

  if (namesFilled === 0 && phonesFilled === 0) return null
  return { participants, namesFilled, phonesFilled }
}
