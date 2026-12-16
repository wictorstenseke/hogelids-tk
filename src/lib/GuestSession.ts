const KEY_EMAIL = 'htk_guest_email'
const KEY_NAME = 'htk_guest_name'
const KEY_BOOKING_COUNT = 'htk_booking_count'
const KEY_BOOKING_IDS = 'htk_guest_booking_ids'
const MAX_BOOKING_IDS = 50
const KEY_JOIN_WELCOME_BANNER_DISMISSED_LADDER =
  'htk_join_welcome_banner_dismissed_ladder_id'

// Legacy: guests used to book with an e-mail. Nothing writes it any more; it
// is only read to prefill the sign-up form for returning guests.
export function getEmail(): string | null {
  return localStorage.getItem(KEY_EMAIL)
}

export function getName(): string | null {
  return localStorage.getItem(KEY_NAME)
}

export function setName(name: string): void {
  localStorage.setItem(KEY_NAME, name)
}

export function getBookingCount(): number {
  const raw = localStorage.getItem(KEY_BOOKING_COUNT)
  if (raw === null) return 0
  const parsed = parseInt(raw, 10)
  return isNaN(parsed) ? 0 : parsed
}

export function incrementBookingCount(): void {
  const next = getBookingCount() + 1
  localStorage.setItem(KEY_BOOKING_COUNT, String(next))
}

// Ids of the bookings this browser made as a guest. They are how a guest's own
// bookings are recognised, and what is handed over to the account on sign-up.
export function getBookingIds(): string[] {
  const raw = localStorage.getItem(KEY_BOOKING_IDS)
  if (raw === null) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((id): id is string => typeof id === 'string')
  } catch {
    return []
  }
}

export function addBookingId(id: string): void {
  const ids = getBookingIds().filter((existing) => existing !== id)
  ids.push(id)
  localStorage.setItem(
    KEY_BOOKING_IDS,
    JSON.stringify(ids.slice(-MAX_BOOKING_IDS))
  )
}

export function clearBookingIds(): void {
  localStorage.removeItem(KEY_BOOKING_IDS)
}

/** Ladder id for which the Stegen “Välkommen” join banner was dismissed (per device). */
export function getJoinWelcomeBannerDismissedLadderId(): string | null {
  return localStorage.getItem(KEY_JOIN_WELCOME_BANNER_DISMISSED_LADDER)
}

export function dismissJoinWelcomeBannerForLadder(ladderId: string): void {
  localStorage.setItem(KEY_JOIN_WELCOME_BANNER_DISMISSED_LADDER, ladderId)
}
