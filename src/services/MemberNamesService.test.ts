import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockDoc,
  mockCollection,
  mockGetDoc,
  mockGetDocs,
  mockQuery,
  mockOrderBy,
} = vi.hoisted(() => ({
  mockDoc: vi.fn((...args: unknown[]) => args),
  mockCollection: vi.fn((...args: unknown[]) => args),
  mockGetDoc: vi.fn(),
  mockGetDocs: vi.fn(),
  mockQuery: vi.fn((...args: unknown[]) => args),
  mockOrderBy: vi.fn((...args: unknown[]) => args),
}))

vi.mock('../lib/firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: mockDoc,
  collection: mockCollection,
  getDoc: mockGetDoc,
  getDocs: mockGetDocs,
  query: mockQuery,
  orderBy: mockOrderBy,
}))

import { getMemberName, listMemberNames } from './MemberNamesService'

function makeDoc(id: string, data: Record<string, unknown>) {
  return { id, data: () => data }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('listMemberNames', () => {
  it('reads the name list, not the profiles', async () => {
    mockGetDocs.mockResolvedValue({ docs: [] })

    await listMemberNames()

    expect(mockCollection).toHaveBeenCalledWith({}, 'memberNames')
    expect(mockCollection).not.toHaveBeenCalledWith({}, 'users')
    expect(mockOrderBy).toHaveBeenCalledWith('displayName')
  })

  it('returns uid and name for every member', async () => {
    mockGetDocs.mockResolvedValue({
      docs: [
        makeDoc('uid-1', { displayName: 'Alice' }),
        makeDoc('uid-2', { displayName: 'Bob' }),
      ],
    })

    await expect(listMemberNames()).resolves.toEqual([
      { uid: 'uid-1', displayName: 'Alice' },
      { uid: 'uid-2', displayName: 'Bob' },
    ])
  })

  it('returns nothing but uid and name, whatever the document holds', async () => {
    mockGetDocs.mockResolvedValue({
      docs: [
        makeDoc('uid-1', {
          displayName: 'Alice',
          email: 'alice@example.com',
          phone: '0700000000',
        }),
      ],
    })

    await expect(listMemberNames()).resolves.toEqual([
      { uid: 'uid-1', displayName: 'Alice' },
    ])
  })

  it('skips entries without a usable name', async () => {
    mockGetDocs.mockResolvedValue({
      docs: [
        makeDoc('uid-1', { displayName: '   ' }),
        makeDoc('uid-2', {}),
        makeDoc('uid-3', { displayName: 42 }),
        makeDoc('uid-4', { displayName: 'Dave' }),
      ],
    })

    await expect(listMemberNames()).resolves.toEqual([
      { uid: 'uid-4', displayName: 'Dave' },
    ])
  })
})

describe('getMemberName', () => {
  it('reads one entry of the name list', async () => {
    mockGetDoc.mockResolvedValue({
      exists: () => true,
      id: 'uid-1',
      data: () => ({ displayName: 'Alice' }),
    })

    await expect(getMemberName('uid-1')).resolves.toEqual({
      uid: 'uid-1',
      displayName: 'Alice',
    })
    expect(mockDoc).toHaveBeenCalledWith({}, 'memberNames', 'uid-1')
  })

  it('returns null for a member without an entry', async () => {
    mockGetDoc.mockResolvedValue({ exists: () => false })

    await expect(getMemberName('uid-missing')).resolves.toBeNull()
  })

  it('returns null when the entry has no usable name', async () => {
    mockGetDoc.mockResolvedValue({
      exists: () => true,
      id: 'uid-1',
      data: () => ({ displayName: '' }),
    })

    await expect(getMemberName('uid-1')).resolves.toBeNull()
  })
})
