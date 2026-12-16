import { describe, expect, it } from 'vitest'
import {
  planLadderSnapshotRepair,
  planMemberNameEntry,
} from './memberNamesBackfill'

describe('planMemberNameEntry', () => {
  it('creates an entry holding only the profile name', () => {
    expect(
      planMemberNameEntry(
        { displayName: 'Anna', email: 'anna@example.com', phone: '0700000000' },
        undefined
      )
    ).toEqual({ displayName: 'Anna' })
  })

  it('leaves an entry that already equals the profile name alone', () => {
    expect(
      planMemberNameEntry({ displayName: 'Anna' }, { displayName: 'Anna' })
    ).toBeNull()
  })

  it('rewrites an entry whose name differs from the profile', () => {
    expect(
      planMemberNameEntry({ displayName: 'Anna B' }, { displayName: 'Anna' })
    ).toEqual({ displayName: 'Anna B' })
  })

  it('rewrites an entry that holds anything besides the name', () => {
    expect(
      planMemberNameEntry(
        { displayName: 'Anna' },
        { displayName: 'Anna', phone: '0700000000' }
      )
    ).toEqual({ displayName: 'Anna' })
  })

  it('skips a profile without a name', () => {
    expect(planMemberNameEntry({ displayName: '  ' }, undefined)).toBeNull()
    expect(planMemberNameEntry({}, undefined)).toBeNull()
    expect(planMemberNameEntry({ displayName: 7 }, undefined)).toBeNull()
  })

  it('skips a profile whose name is an e-mail address', () => {
    // The rules require the entry to equal the profile name, and an address
    // must never reach the list. The member fixes this by saving their profile.
    expect(
      planMemberNameEntry({ displayName: 'anna@example.com' }, undefined)
    ).toBeNull()
  })
})

describe('planLadderSnapshotRepair', () => {
  const profiles = new Map<string, Record<string, unknown>>([
    ['u1', { displayName: 'Anna', phone: '0701111111' }],
    ['u2', { displayName: 'Bo', phone: null }],
  ])

  it('fills a missing name from the profile', () => {
    const plan = planLadderSnapshotRepair(
      {
        status: 'completed',
        participants: [{ uid: 'u1', displayName: '', phone: null, wins: 2 }],
      },
      profiles
    )

    expect(plan).toEqual({
      namesFilled: 1,
      phonesFilled: 0,
      participants: [{ uid: 'u1', displayName: 'Anna', phone: null, wins: 2 }],
    })
  })

  it('fills a missing phone in an active ladder', () => {
    const plan = planLadderSnapshotRepair(
      {
        status: 'active',
        participants: [{ uid: 'u1', displayName: 'Anna', phone: null }],
      },
      profiles
    )

    expect(plan).toEqual({
      namesFilled: 0,
      phonesFilled: 1,
      participants: [{ uid: 'u1', displayName: 'Anna', phone: '0701111111' }],
    })
  })

  it('never adds a phone number to a finished ladder', () => {
    expect(
      planLadderSnapshotRepair(
        {
          status: 'completed',
          participants: [{ uid: 'u1', displayName: 'Anna', phone: null }],
        },
        profiles
      )
    ).toBeNull()
  })

  it('keeps a name and phone the ladder already has', () => {
    expect(
      planLadderSnapshotRepair(
        {
          status: 'active',
          participants: [
            { uid: 'u1', displayName: 'Annan', phone: '0709999999' },
          ],
        },
        profiles
      )
    ).toBeNull()
  })

  it('leaves participants without a profile, or without a phone, untouched', () => {
    expect(
      planLadderSnapshotRepair(
        {
          status: 'active',
          participants: [
            { uid: 'legacy', displayName: 'Gammal', phone: null },
            { uid: 'u2', displayName: 'Bo', phone: null },
          ],
        },
        profiles
      )
    ).toBeNull()
  })

  it('never copies an e-mail address in as a name', () => {
    expect(
      planLadderSnapshotRepair(
        {
          status: 'completed',
          participants: [{ uid: 'u3', displayName: '', phone: null }],
        },
        new Map([['u3', { displayName: 'cecilia@example.com' }]])
      )
    ).toEqual({
      namesFilled: 1,
      phonesFilled: 0,
      participants: [{ uid: 'u3', displayName: 'cecilia', phone: null }],
    })
  })

  it('returns null for a ladder without participants', () => {
    expect(planLadderSnapshotRepair({ status: 'active' }, profiles)).toBeNull()
  })
})
