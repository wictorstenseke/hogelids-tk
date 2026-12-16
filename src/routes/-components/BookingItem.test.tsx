import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { Timestamp } from 'firebase/firestore'
import { describe, expect, it, vi } from 'vitest'
import type { BookingWithId } from '../../services/BookingService'
import type { AuthUser } from '../../lib/useAuth'
import { BookingItem } from './BookingItem'

vi.mock('../../lib/firebase', () => ({ db: {}, functions: {} }))

vi.mock('../../lib/ToastContext', () => ({
  useToast: vi.fn(() => ({ addToast: vi.fn() })),
}))

const member: AuthUser = {
  uid: 'uid-viewer',
  email: 'viewer@example.com',
  displayName: 'Viewer',
}

function makeBooking(overrides: Partial<BookingWithId> = {}): BookingWithId {
  return {
    id: 'booking-1',
    type: 'guest',
    ownerUid: null,
    ownerDisplayName: 'Anna',
    startTime: Timestamp.fromDate(new Date('2026-06-10T10:00:00')),
    endTime: Timestamp.fromDate(new Date('2026-06-10T12:00:00')),
    createdAt: Timestamp.fromDate(new Date('2026-06-01T08:00:00')),
    ...overrides,
  }
}

// Returns the rendered name label (the only element carrying it as title too).
function renderLabel(
  booking: BookingWithId,
  options: { user?: AuthUser | null; guestBookingIds?: string[] } = {}
): { label: string; html: string } {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const { container } = render(
    <QueryClientProvider client={client}>
      <ul>
        <BookingItem
          booking={booking}
          guestBookingIds={options.guestBookingIds ?? []}
          user={options.user ?? null}
        />
      </ul>
    </QueryClientProvider>
  )
  const span = container.querySelector('span[title].truncate')
  return { label: span?.textContent ?? '', html: container.innerHTML }
}

describe('BookingItem label — guest bookings', () => {
  it('shows the guest name to a visitor who is not signed in', () => {
    expect(renderLabel(makeBooking()).label).toBe('Anna')
  })

  it('shows the guest name to a signed-in member', () => {
    expect(renderLabel(makeBooking(), { user: member }).label).toBe('Anna')
  })

  it('shows "Din bokning" for a guest booking made in this browser', () => {
    const { label } = renderLabel(makeBooking({ id: 'booking-7' }), {
      guestBookingIds: ['booking-7'],
    })
    expect(label).toBe('Din bokning')
  })

  it('shows "Medlem", not "Din bokning", once a saved booking is a member booking', () => {
    const { label } = renderLabel(
      makeBooking({ id: 'booking-7', type: 'member', ownerUid: 'uid-1' }),
      { guestBookingIds: ['booking-7'] }
    )
    expect(label).toBe('Medlem')
  })

  it('does not treat another booking as own', () => {
    const { label } = renderLabel(makeBooking({ id: 'booking-7' }), {
      guestBookingIds: ['booking-8'],
    })
    expect(label).toBe('Anna')
  })

  it.each([
    ['not signed in', null],
    ['signed in', member],
  ])(
    'never shows an address for a legacy booking whose name is an e-mail (%s)',
    (_case, user) => {
      const { label, html } = renderLabel(
        makeBooking({
          ownerEmail: 'anna@example.com',
          ownerDisplayName: 'anna@example.com',
        }),
        { user }
      )
      expect(label).toBe('anna')
      expect(html).not.toContain('@')
    }
  )

  it.each([
    ['not signed in', null],
    ['signed in', member],
  ])(
    'falls back to "Gäst", never to the stored e-mail, when there is no name (%s)',
    (_case, user) => {
      const { label, html } = renderLabel(
        makeBooking({ ownerEmail: 'anna@example.com', ownerDisplayName: '' }),
        { user }
      )
      expect(label).toBe('Gäst')
      expect(html).not.toContain('@')
    }
  )
})

describe('BookingItem label — member bookings', () => {
  const memberBooking = makeBooking({
    type: 'member',
    ownerUid: 'uid-owner',
    ownerDisplayName: 'Bo Ek',
  })

  it('shows "Medlem" to a visitor who is not signed in', () => {
    expect(renderLabel(memberBooking).label).toBe('Medlem')
  })

  it('shows the owner name to a signed-in member', () => {
    expect(renderLabel(memberBooking, { user: member }).label).toBe('Bo Ek')
  })

  it('shows the signed-in owner their own name', () => {
    const { label } = renderLabel(
      { ...memberBooking, ownerUid: member.uid },
      { user: member }
    )
    expect(label).toBe('Viewer')
  })

  it('cuts a legacy owner name that is an e-mail', () => {
    const { label, html } = renderLabel(
      {
        ...memberBooking,
        ownerEmail: 'bo@example.com',
        ownerDisplayName: 'bo@example.com',
      },
      { user: member }
    )
    expect(label).toBe('bo')
    expect(html).not.toContain('@')
  })

  it('falls back to "Okänd", never to the stored e-mail, when there is no name', () => {
    const { label, html } = renderLabel(
      { ...memberBooking, ownerEmail: 'bo@example.com', ownerDisplayName: '' },
      { user: member }
    )
    expect(label).toBe('Okänd')
    expect(html).not.toContain('@')
  })

  it('cuts e-mails out of an opponent label', () => {
    const { label, html } = renderLabel(
      {
        ...memberBooking,
        ownerDisplayName: 'bo@example.com',
        opponentUid: 'uid-opp',
        opponentDisplayName: 'cilla@example.com',
      },
      { user: member }
    )
    expect(label).toBe('bo vs cilla')
    expect(html).not.toContain('@')
  })
})

describe('BookingItem label — ladder matches', () => {
  const ladderBooking = makeBooking({
    type: 'member',
    ownerUid: 'uid-a',
    ownerDisplayName: 'Dan',
    ladderId: 'ladder-1',
    playerAId: 'uid-a',
    playerBId: 'uid-b',
    playerAName: 'Dan',
    playerBName: 'Eva',
  })

  it('shows "Stegmatch" to a visitor who is not signed in', () => {
    expect(renderLabel(ladderBooking).label).toBe('Stegmatch')
  })

  it('shows both player names to a signed-in member', () => {
    expect(renderLabel(ladderBooking, { user: member }).label).toBe(
      'Dan vs Eva'
    )
  })

  it('cuts player names that are e-mails', () => {
    const { label, html } = renderLabel(
      {
        ...ladderBooking,
        playerAName: 'dan@example.com',
        playerBName: 'eva@example.com',
      },
      { user: member }
    )
    expect(label).toBe('dan vs eva')
    expect(html).not.toContain('@')
  })
})
