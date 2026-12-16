import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import {
  BOOKINGS_QUERY_KEY,
  type BookingWithId,
} from '../../services/BookingService'
import { BookingForm } from './BookingForm'
import { useIsDesktop } from '../../lib/useIsDesktop'
import type { AuthUser } from '../../lib/useAuth'

const { mockCreateGuestBooking, mockCreateMemberBooking, mockListMemberNames } =
  vi.hoisted(() => ({
    mockCreateGuestBooking: vi.fn(),
    mockCreateMemberBooking: vi.fn(),
    mockListMemberNames: vi.fn(),
  }))

vi.mock('../../lib/firebase', () => ({ db: {} }))

vi.mock('react-datepicker', () => ({
  default: ({
    id,
    selected,
    onChange,
    placeholderText,
  }: {
    id?: string
    selected: Date | null
    onChange: (date: Date | null) => void
    placeholderText?: string
  }) => (
    <input
      id={id}
      type="date"
      value={selected ? selected.toISOString().slice(0, 10) : ''}
      placeholder={placeholderText}
      onChange={(event) =>
        onChange(
          event.target.value ? new Date(`${event.target.value}T12:00:00`) : null
        )
      }
    />
  ),
  registerLocale: vi.fn(),
}))

vi.mock('./TimeSelect', () => ({
  TimeSelect: ({
    value,
    onChange,
    placeholder,
  }: {
    value: string
    onChange: (value: string) => void
    placeholder?: string
  }) => (
    <input
      aria-label={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}))

vi.mock('../../lib/useIsDesktop', () => ({
  useIsDesktop: vi.fn(() => true),
}))

vi.mock('../../lib/ToastContext', () => ({
  useToast: vi.fn(() => ({ addToast: vi.fn() })),
}))

vi.mock('../../services/BookingService', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../services/BookingService')>()
  return {
    ...actual,
    createGuestBooking: mockCreateGuestBooking,
    createMemberBooking: mockCreateMemberBooking,
  }
})

vi.mock('../../services/LadderService', () => ({
  createLadderMatch: vi.fn(),
}))

vi.mock('../../services/MemberNamesService', () => ({
  MEMBER_NAMES_QUERY_KEY: ['memberNames'],
  listMemberNames: mockListMemberNames,
}))

// Stand-in for the mobile drawer: one button that confirms a fixed slot.
vi.mock('./BookingDrawer', () => ({
  BookingDrawer: ({
    onSubmit,
  }: {
    onSubmit: (
      date: string,
      startTime: string,
      endTime: string,
      opponent: null
    ) => Promise<void>
  }) => (
    <button
      type="button"
      onClick={() => void onSubmit('2026-06-10', '10:00', '12:00', null)}
    >
      Bekräfta i lådan
    </button>
  ),
}))

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(useIsDesktop).mockReturnValue(true)
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function BookingHarness({ user = null }: { user?: AuthUser | null }) {
  const bookingsQuery = useQuery({
    queryKey: BOOKINGS_QUERY_KEY,
    queryFn: async () => [] as BookingWithId[],
    initialData: [] as BookingWithId[],
    staleTime: Infinity,
  })

  return (
    <BookingForm
      existingBookings={bookingsQuery.data}
      onSuccess={vi.fn()}
      user={user}
    />
  )
}

function renderWithQueryClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
  return { client }
}

function fillDesktopSlot() {
  fireEvent.change(screen.getByLabelText('Datum'), {
    target: { value: '2026-06-10' },
  })
  fireEvent.change(screen.getByLabelText('Välj starttid'), {
    target: { value: '10:00' },
  })
}

const SLOT_START = new Date('2026-06-10T10:00:00')
const SLOT_END = new Date('2026-06-10T12:00:00')

describe('BookingForm', () => {
  it('does not show an overlap warning from its own optimistic booking while submitting', async () => {
    const pendingBooking = deferred<string>()
    mockCreateGuestBooking.mockReturnValue(pendingBooking.promise)

    renderWithQueryClient(<BookingHarness />)

    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Namn'), 'Gästen')
    fireEvent.change(screen.getByLabelText('Datum'), {
      target: { value: '2026-06-10' },
    })
    fireEvent.change(screen.getByLabelText('Välj starttid'), {
      target: { value: '10:00' },
    })

    await user.click(screen.getByRole('button', { name: 'Boka bana' }))

    await waitFor(() => {
      expect(mockCreateGuestBooking).toHaveBeenCalled()
    })
    expect(screen.getByRole('button', { name: 'Bokar…' })).toBeDisabled()
    expect(
      screen.queryByText(/överlappar med vald tid/i)
    ).not.toBeInTheDocument()
  })

  it('asks guests for a name, not an e-mail', () => {
    renderWithQueryClient(<BookingHarness />)

    expect(screen.queryByLabelText('E-post')).not.toBeInTheDocument()
    const input = screen.getByLabelText('Namn')
    expect(input).toHaveAttribute('id', 'booking-name')
    expect(input).toHaveAttribute('type', 'text')
    expect(input).toHaveAttribute('autocomplete', 'name')
    expect(input).toHaveAttribute('maxlength', '40')
    expect(input).toHaveAttribute('placeholder', 'Ditt namn')
  })

  it('prefills the name a returning guest used last time', () => {
    localStorage.setItem('htk_guest_name', 'Anna')

    renderWithQueryClient(<BookingHarness />)

    expect(screen.getByLabelText('Namn')).toHaveValue('Anna')
  })

  it('books as guest with the typed name and remembers the booking', async () => {
    mockCreateGuestBooking.mockResolvedValue('booking-new')
    renderWithQueryClient(<BookingHarness />)

    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Namn'), '  Anna Berg ')
    fillDesktopSlot()
    await user.click(screen.getByRole('button', { name: 'Boka bana' }))

    await waitFor(() => {
      expect(localStorage.getItem('htk_booking_count')).toBe('1')
    })
    expect(mockCreateGuestBooking).toHaveBeenCalledTimes(1)
    expect(mockCreateGuestBooking).toHaveBeenCalledWith(
      'Anna Berg',
      SLOT_START,
      SLOT_END
    )
    expect(localStorage.getItem('htk_guest_name')).toBe('Anna Berg')
    expect(localStorage.getItem('htk_guest_booking_ids')).toBe(
      JSON.stringify(['booking-new'])
    )
    expect(localStorage.getItem('htk_guest_email')).toBeNull()
  })

  it('cuts a typed e-mail address at the @ before storing it', async () => {
    mockCreateGuestBooking.mockResolvedValue('booking-new')
    renderWithQueryClient(<BookingHarness />)

    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Namn'), 'anna@example.com')
    fillDesktopSlot()
    await user.click(screen.getByRole('button', { name: 'Boka bana' }))

    await waitFor(() => {
      expect(localStorage.getItem('htk_guest_name')).toBe('anna')
    })
    expect(mockCreateGuestBooking).toHaveBeenCalledWith(
      'anna',
      SLOT_START,
      SLOT_END
    )
    expect(JSON.stringify({ ...localStorage })).not.toContain('@')
  })

  it('shows the guest name, and no e-mail, on the optimistic booking', async () => {
    const pendingBooking = deferred<string>()
    mockCreateGuestBooking.mockReturnValue(pendingBooking.promise)
    const { client } = renderWithQueryClient(<BookingHarness />)

    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Namn'), 'anna@example.com')
    fillDesktopSlot()
    await user.click(screen.getByRole('button', { name: 'Boka bana' }))

    await waitFor(() => {
      expect(mockCreateGuestBooking).toHaveBeenCalled()
    })
    const cached = client.getQueryData<BookingWithId[]>(BOOKINGS_QUERY_KEY)
    expect(cached).toHaveLength(1)
    expect(cached?.[0]).toMatchObject({
      type: 'guest',
      ownerUid: null,
      ownerDisplayName: 'anna',
    })
    expect(cached?.[0]).not.toHaveProperty('ownerEmail')
  })

  it('does not book without a name', async () => {
    renderWithQueryClient(<BookingHarness />)

    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Namn'), '   ')
    fillDesktopSlot()
    await user.click(screen.getByRole('button', { name: 'Boka bana' }))

    expect(
      await screen.findByText('Fyll i alla fält innan du bokar.')
    ).toBeInTheDocument()
    expect(mockCreateGuestBooking).not.toHaveBeenCalled()
  })

  it('books as member by uid and name, without an e-mail', async () => {
    mockCreateMemberBooking.mockResolvedValue('booking-member')
    const { client } = renderWithQueryClient(
      <BookingHarness
        user={{
          uid: 'uid-1',
          email: 'member@example.com',
          displayName: 'Bo Ek',
        }}
      />
    )

    expect(screen.queryByLabelText('Namn')).not.toBeInTheDocument()
    const user = userEvent.setup()
    fillDesktopSlot()
    await user.click(screen.getByRole('button', { name: 'Boka bana' }))

    await waitFor(() => {
      expect(mockCreateMemberBooking).toHaveBeenCalledWith(
        'uid-1',
        'Bo Ek',
        SLOT_START,
        SLOT_END,
        undefined
      )
    })
    await waitFor(() => {
      expect(
        client.getQueryData<BookingWithId[]>(BOOKINGS_QUERY_KEY)?.[0]?.id
      ).toBe('booking-member')
    })
    expect(
      client.getQueryData<BookingWithId[]>(BOOKINGS_QUERY_KEY)?.[0]
    ).not.toHaveProperty('ownerEmail')
    expect(localStorage.getItem('htk_guest_booking_ids')).toBeNull()
  })

  it('offers the other members as opponents, from the name list', async () => {
    mockListMemberNames.mockResolvedValue([
      { uid: 'uid-1', displayName: 'Bo Ek' },
      { uid: 'uid-2', displayName: 'Cia Al' },
    ])
    mockCreateMemberBooking.mockResolvedValue('booking-member')
    renderWithQueryClient(
      <BookingHarness
        user={{
          uid: 'uid-1',
          email: 'member@example.com',
          displayName: 'Bo Ek',
        }}
      />
    )

    const user = userEvent.setup()
    fillDesktopSlot()
    await user.click(screen.getByRole('button', { name: 'Välj motspelare' }))
    await user.click(await screen.findByRole('button', { name: 'Cia Al' }))
    // The member booking never offers the member themself as opponent.
    expect(
      screen.queryByRole('button', { name: 'Bo Ek' })
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Boka bana' }))

    await waitFor(() => {
      expect(mockCreateMemberBooking).toHaveBeenCalledWith(
        'uid-1',
        'Bo Ek',
        SLOT_START,
        SLOT_END,
        { uid: 'uid-2', displayName: 'Cia Al' }
      )
    })
  })

  describe('mobile', () => {
    beforeEach(() => {
      vi.mocked(useIsDesktop).mockReturnValue(false)
    })

    it('keeps the booking button disabled until a name is typed', async () => {
      renderWithQueryClient(<BookingHarness />)

      const button = screen.getByRole('button', { name: 'Boka banan' })
      expect(button).toBeDisabled()

      const user = userEvent.setup()
      await user.type(screen.getByLabelText('Namn'), '  ')
      expect(button).toBeDisabled()

      await user.type(screen.getByLabelText('Namn'), 'Anna')
      expect(button).toBeEnabled()
    })

    it('books as guest from the drawer with the name cut at the @', async () => {
      mockCreateGuestBooking.mockResolvedValue('booking-mobile')
      renderWithQueryClient(<BookingHarness />)

      const user = userEvent.setup()
      await user.type(screen.getByLabelText('Namn'), 'anna@example.com')
      await user.click(screen.getByRole('button', { name: 'Boka banan' }))
      await user.click(screen.getByRole('button', { name: 'Bekräfta i lådan' }))

      await waitFor(() => {
        expect(localStorage.getItem('htk_booking_count')).toBe('1')
      })
      expect(mockCreateGuestBooking).toHaveBeenCalledWith(
        'anna',
        SLOT_START,
        SLOT_END
      )
      expect(localStorage.getItem('htk_guest_name')).toBe('anna')
      expect(localStorage.getItem('htk_guest_booking_ids')).toBe(
        JSON.stringify(['booking-mobile'])
      )
      expect(JSON.stringify({ ...localStorage })).not.toContain('@')
    })
  })
})
