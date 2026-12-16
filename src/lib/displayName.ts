const NAME_FALLBACK = 'Gäst'

// Guest bookings used to store the guest's e-mail as display name, and member
// names could fall back to the e-mail when a profile had none. Nothing that is
// shown or stored as a name may be an address: keep what is before the "@" so
// it still reads as a name.
export function nameWithoutEmail<T>(name: T): T {
  if (typeof name !== 'string') return name
  const at = name.indexOf('@')
  if (at === -1) return name
  return (name.slice(0, at).trim() || NAME_FALLBACK) as T
}
