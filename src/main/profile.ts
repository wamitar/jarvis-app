// Loading the saved profile. Profiles saved before the field setting existed are migrated here, in one place.
import type { Profile } from '../shared/types'
import { emptyProfile } from '../shared/types'
import { isFieldId, type FieldId } from '../shared/fields'
import * as db from './db'

export const FIELD_REQUIRED = 'Choose your field in Profile first'

// Strict, explicit table, first match wins. "Computer Science" is software, never computer engineering.
const MAJOR_TABLE: [RegExp, FieldId][] = [
  [/mechanical|mechatronic/i, 'mechanical'],
  [/financ/i, 'finance'],
  [/accounting|accountancy/i, 'accounting'],
  [/commerce|business/i, 'business'],
  [/economic/i, 'economics'],
  [/computer\s+(engineering|systems engineering)|electrical\s+and\s+computer|computer\s+and\s+electrical/i, 'computer'],
  [/computer\s+science|software|computing science|informatics/i, 'software'],
  [/electrical|electronic/i, 'electrical'],
  [/civil/i, 'civil'],
  [/chemical/i, 'chemical'],
  [/biomedical/i, 'biomedical'],
  [/industrial/i, 'industrial'],
  [/aerospace|aeronautical/i, 'aerospace'],
  [/data\s+science|statistic/i, 'data']
]
/** The field a major names, or '' when the major is not in the table. */
export function fieldFromMajor(major: string): FieldId | '' {
  for (const [re, id] of MAJOR_TABLE) if (re.test(major || '')) return id
  return ''
}

/**
 * Turns whatever is saved (nothing, an old profile, a new one) into a full profile.
 * - Nothing saved: a brand-new profile, major '' and field ''.
 * - Saved without a major key: major '' and field '' (never guessed; the owner's saved profile has an explicit major).
 * - No valid field saved: inferred from the saved major; unknown majors give '' (the Profile page asks).
 */
export function normalizeProfile(saved: Partial<Profile> | null | undefined): Profile {
  const base = emptyProfile()
  if (!saved || typeof saved !== 'object' || !Object.keys(saved).length) return base
  const p: Profile = { ...base, ...saved }
  if (typeof saved.major !== 'string') p.major = ''
  if (!isFieldId(p.field)) p.field = fieldFromMajor(p.major)
  if (typeof p.searchKeywords !== 'string') p.searchKeywords = ''
  if (p.homeRegion !== 'ontario' && p.homeRegion !== 'canada' && p.homeRegion !== 'none') p.homeRegion = 'ontario'
  return p
}

/** The saved profile, migrated. */
export const loadProfile = (): Profile => normalizeProfile(db.kvGet<Partial<Profile> | null>('profile', null))
