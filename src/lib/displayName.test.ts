import { describe, it, expect } from 'vitest'
import { nameWithoutEmail } from './displayName'

describe('nameWithoutEmail', () => {
  it('returns a plain name unchanged', () => {
    expect(nameWithoutEmail('Anna Berg')).toBe('Anna Berg')
  })

  it('keeps only the part before the @', () => {
    expect(nameWithoutEmail('anna@example.com')).toBe('anna')
  })

  it('trims the part before the @', () => {
    expect(nameWithoutEmail('  anna  @example.com')).toBe('anna')
  })

  it('falls back to "Gäst" when nothing is left before the @', () => {
    expect(nameWithoutEmail('@example.com')).toBe('Gäst')
    expect(nameWithoutEmail('  @example.com')).toBe('Gäst')
  })

  it('cuts at the first @', () => {
    expect(nameWithoutEmail('anna@berg@example.com')).toBe('anna')
  })

  it('passes non-strings through unchanged', () => {
    expect(nameWithoutEmail(undefined)).toBeUndefined()
  })

  it('returns an empty string unchanged', () => {
    expect(nameWithoutEmail('')).toBe('')
  })
})
