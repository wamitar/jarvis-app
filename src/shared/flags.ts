import type { AutoApplyResult, FlagTag } from './types'

/** The category of an auto-apply flag: the stored tag, or one worked out from the reason text. */
export function flagTag(r: Pick<AutoApplyResult, 'reason' | 'tag'>): FlagTag {
  if (r.tag) return r.tag
  const s = r.reason
  if (/robot/i.test(s)) return 'robot'
  if (/already applied/i.test(s)) return 'already-applied'
  if (/account step|sign-in not accepted|sign-in|create an account|email verification/i.test(s)) return 'account'
  if (/no confirmation after/i.test(s)) return 'check-submitted'
  if (/required field left empty/i.test(s)) return 'needs-answer'
  return 'other'
}

export const FLAG_TAG_LABEL: Record<FlagTag, string> = {
  robot: 'Robot check: apply yourself', 'already-applied': 'Already applied', account: 'Account step: needs you',
  'check-submitted': 'Check if submitted', 'needs-answer': 'Needs an answer', other: 'Flagged'
}
