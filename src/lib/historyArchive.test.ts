import { describe, it, expect } from 'vitest'
import { Timestamp } from 'firebase/firestore'
import {
  buildArchive,
  archivedToBooking,
  HISTORY_ARCHIVE_VERSION,
} from './historyArchive'
import type { BookingWithId } from '../services/BookingService'
import type { Ladder, LadderParticipant } from '../services/LadderService'

function mkBooking(
  overrides: { endTime: Date; id: string } & Omit<
    Partial<BookingWithId>,
    'endTime' | 'id'
  >
): BookingWithId {
  const start = overrides.startTime ?? Timestamp.fromDate(overrides.endTime)
  const end = Timestamp.fromDate(overrides.endTime)
  return {
    id: overrides.id,
    type: overrides.type ?? 'member',
    ownerEmail: overrides.ownerEmail ?? 'a@b.c',
    ownerUid: overrides.ownerUid ?? null,
    ownerDisplayName: overrides.ownerDisplayName ?? 'A',
    startTime: start as Timestamp,
    endTime: end,
    createdAt: overrides.createdAt ?? end,
    ...(overrides.ladderId
      ? {
          ladderId: overrides.ladderId,
          playerAId: overrides.playerAId,
          playerBId: overrides.playerBId,
          playerAName: overrides.playerAName,
          playerBName: overrides.playerBName,
        }
      : {}),
    ...(overrides.opponentUid
      ? {
          opponentUid: overrides.opponentUid,
          opponentDisplayName: overrides.opponentDisplayName,
        }
      : {}),
  }
}

describe('buildArchive', () => {
  it('only includes bookings with endTime.year < currentYear', () => {
    const bookings: BookingWithId[] = [
      mkBooking({ id: '1', endTime: new Date('2023-06-01T10:00:00Z') }),
      mkBooking({ id: '2', endTime: new Date('2024-12-31T23:59:00Z') }),
      mkBooking({ id: '3', endTime: new Date('2025-01-01T08:00:00Z') }),
      mkBooking({ id: '4', endTime: new Date('2026-04-29T12:00:00Z') }),
    ]
    const archive = buildArchive(bookings, 2026)
    const ids = archive.bookings.map((b) => b.id).sort()
    expect(ids).toEqual(['1', '2', '3'])
  })

  it('records lastArchivedYear and earliestYear from kept bookings', () => {
    const bookings: BookingWithId[] = [
      mkBooking({ id: 'a', endTime: new Date('2018-03-01T10:00:00Z') }),
      mkBooking({ id: 'b', endTime: new Date('2024-09-01T10:00:00Z') }),
    ]
    const archive = buildArchive(bookings, 2026)
    expect(archive.earliestYear).toBe(2018)
    expect(archive.lastArchivedYear).toBe(2025)
  })

  it('sets lastArchivedYear to currentYear-1 even when archive is empty', () => {
    const archive = buildArchive([], 2026)
    expect(archive.bookings).toEqual([])
    expect(archive.lastArchivedYear).toBe(2025)
    expect(archive.earliestYear).toBe(2025)
  })

  it('serializes Timestamps as {seconds, nanoseconds}', () => {
    const ts = Timestamp.fromMillis(1700000000_000)
    const bookings: BookingWithId[] = [
      mkBooking({
        id: 'x',
        endTime: ts.toDate(),
        startTime: ts,
        createdAt: ts,
      }),
    ]
    const archive = buildArchive(bookings, 2026)
    const archived = archive.bookings[0]
    expect(archived.endTime.seconds).toBe(ts.seconds)
    expect(archived.endTime.nanoseconds).toBe(ts.nanoseconds)
  })

  it('preserves optional ladder fields when present', () => {
    const bookings: BookingWithId[] = [
      mkBooking({
        id: 'l',
        endTime: new Date('2024-05-01T10:00:00Z'),
        ladderId: 'main',
        playerAId: 'pa',
        playerBId: 'pb',
        playerAName: 'Alice',
        playerBName: 'Bob',
      }),
    ]
    const archive = buildArchive(bookings, 2026)
    const archived = archive.bookings[0]
    expect(archived.ladderId).toBe('main')
    expect(archived.playerAName).toBe('Alice')
  })

  it('preserves optional opponent fields when present', () => {
    const bookings: BookingWithId[] = [
      mkBooking({
        id: 'o',
        endTime: new Date('2026-06-01T10:00:00Z'),
        ownerDisplayName: 'Anna',
        opponentUid: 'uid-erik',
        opponentDisplayName: 'Erik',
      }),
    ]
    const archive = buildArchive(bookings, 2027)
    const archived = archive.bookings[0]
    expect(archived.opponentUid).toBe('uid-erik')
    expect(archived.opponentDisplayName).toBe('Erik')
  })

  it('stamps version + generatedAt', () => {
    const before = Date.now()
    const archive = buildArchive([], 2026)
    expect(archive.version).toBe(HISTORY_ARCHIVE_VERSION)
    expect(archive.generatedAt).toBeGreaterThanOrEqual(before)
  })
})

describe('archivedToBooking', () => {
  it('round-trips through buildArchive + archivedToBooking', () => {
    const original: BookingWithId = mkBooking({
      id: 'r',
      endTime: new Date('2024-06-01T10:00:00Z'),
      type: 'guest',
      ownerEmail: 'g@h.se',
      ownerDisplayName: 'Gäst',
    })
    const archive = buildArchive([original], 2026)
    const restored = archivedToBooking(archive.bookings[0])
    expect(restored.id).toBe(original.id)
    expect(restored.type).toBe('guest')
    expect(restored.ownerDisplayName).toBe('Gäst')
    expect(restored.endTime.toMillis()).toBe(original.endTime.toMillis())
    expect(restored.endTime).toBeInstanceOf(Timestamp)
  })
})

describe('archivedToBooking opponent', () => {
  it('round-trips opponent fields so historik renders "A vs B"', () => {
    const original: BookingWithId = mkBooking({
      id: 'ro',
      endTime: new Date('2026-06-01T10:00:00Z'),
      ownerDisplayName: 'Anna',
      opponentUid: 'uid-erik',
      opponentDisplayName: 'Erik',
    })
    const archive = buildArchive([original], 2027)
    const restored = archivedToBooking(archive.bookings[0])
    expect(restored.opponentUid).toBe('uid-erik')
    expect(restored.opponentDisplayName).toBe('Erik')
  })
})

describe('archive shape (consumed by historyStats)', () => {
  it('archived bookings provide endTime.toDate()', () => {
    const archive = buildArchive(
      [mkBooking({ id: '1', endTime: new Date('2024-01-01T00:00:00Z') })],
      2026
    )
    const restored = archivedToBooking(archive.bookings[0])
    expect(restored.endTime.toDate().getFullYear()).toBe(2024)
  })
})

function mkLadder(participants: LadderParticipant[]): Ladder {
  const ts = Timestamp.fromDate(new Date('2026-09-01T10:00:00Z'))
  return {
    id: 'ladder-2026',
    name: 'Stegen 2026',
    year: 2026,
    status: 'completed',
    joinOpensAt: null,
    tournamentStartsAt: null,
    createdAt: ts,
    completedAt: ts,
    participants,
  }
}

// The archive is committed to a public repo and served to every visitor, so
// nothing in it may identify how to contact a person.
describe('buildArchive keeps contact details out of the public archive', () => {
  const END_2026 = new Date('2026-06-01T10:00:00Z')

  it('drops a real owner e-mail', () => {
    const archive = buildArchive(
      [
        mkBooking({
          id: 'm',
          endTime: END_2026,
          ownerEmail: 'anna.berg@example.com',
          ownerDisplayName: 'Anna Berg',
        }),
      ],
      2027
    )
    expect(archive.bookings[0].ownerEmail).toBe('')
    expect(archive.bookings[0].ownerDisplayName).toBe('Anna Berg')
  })

  it('archives a booking that stores no owner e-mail with an empty one', () => {
    const booking = mkBooking({ id: 'new', endTime: END_2026 })
    delete booking.ownerEmail
    const archive = buildArchive([booking], 2027)
    expect(archive.bookings[0].ownerEmail).toBe('')
  })

  it.each(['imported@htk.se', 'migrated@htk.se'])(
    'keeps the legacy marker %s so history can still filter on it',
    (marker) => {
      const archive = buildArchive(
        [mkBooking({ id: 'legacy', endTime: END_2026, ownerEmail: marker })],
        2027
      )
      expect(archive.bookings[0].ownerEmail).toBe(marker)
    }
  )

  it.each([
    ['wictor@example.com', 'wictor'],
    ['anna.berg@example.com', 'anna.berg'],
    ['  Erik@Example.com ', 'Erik'],
    ['@example.com', 'Gäst'],
    ['Anna Berg', 'Anna Berg'],
  ])('shows guest name %j as %j', (stored, shown) => {
    const archive = buildArchive(
      [
        mkBooking({
          id: 'g',
          endTime: END_2026,
          type: 'guest',
          ownerEmail: 'wictor@example.com',
          ownerDisplayName: stored,
        }),
      ],
      2027
    )
    expect(archive.bookings[0].ownerDisplayName).toBe(shown)
  })

  it('cuts e-mails out of ladder player names', () => {
    const archive = buildArchive(
      [
        mkBooking({
          id: 'l',
          endTime: END_2026,
          ladderId: 'ladder-2026',
          playerAId: 'pa',
          playerBId: 'pb',
          playerAName: 'kalle@example.com',
          playerBName: 'Bob',
        }),
      ],
      2027
    )
    expect(archive.bookings[0].playerAName).toBe('kalle')
    expect(archive.bookings[0].playerBName).toBe('Bob')
  })

  it('cuts e-mails out of opponent names', () => {
    const archive = buildArchive(
      [
        mkBooking({
          id: 'o',
          endTime: END_2026,
          opponentUid: 'uid-erik',
          opponentDisplayName: 'erik@example.com',
        }),
      ],
      2027
    )
    expect(archive.bookings[0].opponentDisplayName).toBe('erik')
  })

  it('removes phone numbers from completed ladder participants', () => {
    const archive = buildArchive([], 2027, [
      mkLadder([
        {
          uid: 'u1',
          displayName: 'Anna Berg',
          phone: '0701234567',
          position: 1,
          wins: 3,
          losses: 1,
          paused: false,
        },
      ]),
    ])
    expect(archive.completedLadders[0].participants).toEqual([
      {
        uid: 'u1',
        displayName: 'Anna Berg',
        position: 1,
        wins: 3,
        losses: 1,
        paused: false,
      },
    ])
  })

  it('cuts e-mails out of ladder participant names', () => {
    const archive = buildArchive([], 2027, [
      mkLadder([
        {
          uid: 'u2',
          displayName: 'kalle@example.com',
          position: 2,
          wins: 0,
          losses: 0,
          paused: false,
          inPool: true,
        },
      ]),
    ])
    expect(archive.completedLadders[0].participants[0].displayName).toBe(
      'kalle'
    )
    expect(archive.completedLadders[0].participants[0].inPool).toBe(true)
  })

  it('writes no e-mail address or phone number anywhere in the file', () => {
    const archive = buildArchive(
      [
        mkBooking({
          id: 'guest',
          endTime: END_2026,
          type: 'guest',
          ownerEmail: 'guest@example.com',
          ownerDisplayName: 'guest@example.com',
        }),
        mkBooking({
          id: 'match',
          endTime: END_2026,
          ownerEmail: 'owner@example.com',
          ownerDisplayName: 'owner@example.com',
          ladderId: 'ladder-2026',
          playerAId: 'pa',
          playerBId: 'pb',
          playerAName: 'a@example.com',
          playerBName: 'b@example.com',
        }),
        mkBooking({
          id: 'friendly',
          endTime: END_2026,
          ownerEmail: 'owner@example.com',
          opponentUid: 'uid-x',
          opponentDisplayName: 'x@example.com',
        }),
      ],
      2027,
      [
        mkLadder([
          {
            uid: 'u1',
            displayName: 'p@example.com',
            phone: '0701234567',
            position: 1,
            wins: 0,
            losses: 0,
            paused: false,
          },
        ]),
      ]
    )
    const file = JSON.stringify(archive)
    expect(file).not.toContain('@')
    expect(file).not.toContain('0701234567')
    expect(file).not.toContain('phone')
  })
})
