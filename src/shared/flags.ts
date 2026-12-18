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
  'check-submitted': 'Check if submitted', 'needs-answer': 'Needs an answer', other: 'Needs you'
}

/**
 * What to do with a job after auto-apply flagged it:
 * - remove: a dead end nobody can apply through (closed, dead link, no form): the job leaves the list.
 * - applied: the site says you already applied: the job is marked Applied.
 * - retry: a glitch that often passes (stuck page, time limit, site error): tried once more on the next scheduled
 *   run, and removed if it fails again.
 * - keep: something only you can do (robot check, account, an answer or upload, check if it went through).
 */
export type FlagAction = 'remove' | 'applied' | 'retry' | 'keep'
export function flagAction(r: Pick<AutoApplyResult, 'outcome' | 'reason'>): FlagAction {
  if (r.outcome !== 'flagged') return 'keep'
  const s = r.reason
  if (/already applied|already submitted/i.test(s)) return 'applied'
  if (/posting has closed|link looks dead|only a job-alert sign-up|^no application form found/i.test(s)) return 'remove'
  if (/^stuck:|^took longer than|^the site said: "there was an error|^site did not accept the application|^no submit button found|^the site refused or could not serve the page/i.test(s)) return 'retry'
  return 'keep'
}
