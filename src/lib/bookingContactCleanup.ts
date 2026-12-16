import { nameWithoutEmail } from './displayName'

// Placeholders written by the legacy import — not real addresses. The history
// UI filters on them, so they are the only owner e-mails a booking may keep.
const LEGACY_OWNER_EMAILS = new Set(['imported@htk.se', 'migrated@htk.se'])

// Every booking field that is shown as a name.
const NAME_FIELDS = [
  'ownerDisplayName',
  'playerAName',
  'playerBName',
  'opponentDisplayName',
] as const

export interface BookingContactCleanup {
  // The ownerEmail field is to be deleted from the document.
  removeOwnerEmail: boolean
  // Name fields to overwrite, already cut at the "@".
  set: Record<string, string>
}

// Decides what has to change on one stored booking so that it carries no
// e-mail address. Returns null when the booking is already clean.
export function planBookingContactCleanup(
  data: Record<string, unknown>
): BookingContactCleanup | null {
  const ownerEmail = data['ownerEmail']
  const removeOwnerEmail =
    ownerEmail !== undefined &&
    !(typeof ownerEmail === 'string' && LEGACY_OWNER_EMAILS.has(ownerEmail))

  const set: Record<string, string> = {}
  for (const field of NAME_FIELDS) {
    const name = data[field]
    if (typeof name === 'string' && name.includes('@')) {
      set[field] = nameWithoutEmail(name)
    }
  }

  if (!removeOwnerEmail && Object.keys(set).length === 0) return null
  return { removeOwnerEmail, set }
}
