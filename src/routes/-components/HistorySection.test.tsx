import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { Timestamp } from 'firebase/firestore'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getBookingsByYear,
  type BookingWithId,
} from '../../services/BookingService'
import { HistorySection } from './HistorySection'

vi.mock('../../lib/firebase', () => ({ db: {}, functions: {} }))

vi.mock('../../services/BookingService', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../services/BookingService')>()
  return { ...actual, getBookingsByYear: vi.fn() }
})

const YEAR = 2026

// Nothing archived for YEAR, so the rows are read live.
vi.mock('../../services/HistoryArchiveService', () => ({
  HISTORY_ARCHIVE_QUERY_KEY: ['history-archive'],
  getArchivedBookingsByYear: vi.fn(() => []),
  loadHistoryArchive: vi.fn(() =>
    Promise.resolve({
      version: 1,
      generatedAt: 0,
      earliestYear: 2025,
      lastArchivedYear: 2025,
      bookings: [],
      completedLadders: [],
    })
  ),
}))

function booking(overrides: Partial<BookingWithId>): BookingWithId {
  return {
    id: 'booking-1',
    type: 'guest',
    ownerUid: null,
    ownerDisplayName: 'Anna',
    startTime: Timestamp.fromDate(new Date(`${YEAR}-06-10T10:00:00`)),
    endTime: Timestamp.fromDate(new Date(`${YEAR}-06-10T12:00:00`)),
    createdAt: Timestamp.fromDate(new Date(`${YEAR}-06-01T08:00:00`)),
    ...overrides,
  }
}

function renderHistory() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <HistorySection currentYear={YEAR} earliestYear={YEAR} />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  // jsdom has no ResizeObserver; the year-chip row measures itself with one.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
})

describe('HistorySection — historik rows', () => {
  it('never shows an address for bookings whose stored names are e-mails', async () => {
    vi.mocked(getBookingsByYear).mockResolvedValue([
      booking({
        id: 'legacy-guest',
        ownerEmail: 'anna@example.com',
        ownerDisplayName: 'anna@example.com',
      }),
      booking({
        id: 'legacy-opponent',
        type: 'member',
        ownerUid: 'uid-bo',
        ownerDisplayName: 'bo@example.com',
        opponentUid: 'uid-cilla',
        opponentDisplayName: 'cilla@example.com',
      }),
      booking({
        id: 'legacy-ladder',
        type: 'member',
        ownerUid: 'uid-dan',
        ownerDisplayName: 'Dan',
        ladderId: 'ladder-1',
        playerAId: 'uid-dan',
        playerBId: 'uid-eva',
        playerAName: 'dan@example.com',
        playerBName: 'eva@example.com',
      }),
    ])

    const { container } = renderHistory()

    expect(await screen.findByText('anna')).toBeInTheDocument()
    expect(screen.getByText('bo vs cilla')).toBeInTheDocument()
    expect(screen.getByText('dan vs eva')).toBeInTheDocument()
    expect(container.innerHTML).not.toContain('@')
  })

  it('still hides bookings carrying the legacy import marker', async () => {
    vi.mocked(getBookingsByYear).mockResolvedValue([
      booking({ id: 'kept', ownerDisplayName: 'Anna' }),
      booking({
        id: 'imported',
        ownerEmail: 'imported@htk.se',
        ownerDisplayName: 'Importerad',
      }),
    ])

    renderHistory()

    expect(await screen.findByText('Anna')).toBeInTheDocument()
    expect(screen.queryByText('Importerad')).not.toBeInTheDocument()
  })
})
