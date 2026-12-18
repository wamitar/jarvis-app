// Application status emails, read from the user's own Gmail (read-only):
//  - "Thank you for applying / we received your application" confirmations mark the matching stored job Applied.
//  - Interview or assessment invitations, offers, recruiter outreach from a real person, and "position closed" notices
//    are kept as highlights (kv 'mailHighlights') for the UI to show, each with the stored job it is about when one matches.
//  - Rejections are not handled here: rejections.ts does that (it needs the AI to tell which job is rejected).
// Deterministic (no AI). No Electron or database imports, so a script can call it; refresh.ts applies the decisions.
import type { Job } from '../../shared/types'
import { companyKey } from '../sources/simplify'
import { getMessage, searchAllIds, type MailItem } from './gmail'
import { senderName } from './job-alerts'

export type MailKind = 'confirmation' | 'rejection' | 'closed' | 'interview' | 'assessment' | 'offer' | 'recruiter'
export interface MailHighlight { id: string; kind: Exclude<MailKind, 'confirmation' | 'rejection'>; from: string; subject: string; at: string; jobId: string | null; company: string }
export interface AppliedDecision { jobId: string; msgId: string; note: string }

// Senders of job alerts and digests: never status mail.
const ALERT_MAIL = /jobalerts-noreply@linkedin|jobs-noreply@linkedin|jobs-listings@linkedin|messages-noreply@linkedin|notifications-noreply@linkedin|@e\.linkedin|@(?:[a-z0-9-]+\.)*glassdoor\.|@noreply\d*\.jobs2web\.com|@careeralerts\.|newsletter|digest@|ziprecruiter|simplify/i

const REJECT = /not (?:be )?moving (?:you |your application |your candidacy )?forward|will not be moving|move forward with other|decided (?:not to (?:move|proceed|continue|pursue)|to (?:pursue|move forward with|proceed with) (?:other|another|different))|regret to inform|no longer under consideration|unable to offer|not be proceeding|(?:filled|closed) the (?:role|position)|position (?:has been|was|is now) filled|not been selected|not (?:been )?successful|will not be (?:selected|considered|proceeding)|unfortunately,? (?:we|you|your|after)\b[^.]{0,60}\b(?:not|unable|decided|filled|selected another|chosen)\b/i
const CLOSED = /position (?:has been |is |was )?(?:now )?(?:closed|cancel+ed|withdrawn|no longer (?:available|open))|(?:role|posting|requisition|job) (?:has been |is |was )?(?:now )?(?:closed|cancel+ed|withdrawn|no longer (?:available|open))|no longer accepting applications/i
const OFFER = /pleased to offer|offer letter|offer of employment|extend (?:you )?an offer|formal offer/i
const ASSESS = /online assessment|assessment (?:invitation|link)|invit\w+ (?:you )?to (?:complete )?(?:an? |the )?(?:\w+ )?assessment|hirevue|codesignal|hackerrank|coding challenge|video interview|one-way interview|pymetrics|criteria cognitive/i
const INTERVIEW = /(?:please|kindly) (?:select|choose|pick|book|schedule|confirm|reply with) [^.]{0,60}(?:time|slot|availability|interview|call)|invit\w+ (?:you )?to (?:an? |the )?(?:\w+ )?(?:interview|screen)|schedule (?:an? |your )?(?:\w+ )?(?:interview|call|chat)|interview (?:invitation|request|scheduled|confirmation|availability)|phone screen|we(?:'d| would) (?:like|love) to (?:speak|chat|talk|meet)|move (?:you )?to the next (?:step|round|stage)/i
const CONFIRM = /thank you for (?:taking the time to )?(?:applying|apply|your application|submitting your application|your (?:online )?submission|your interest in (?:the|our) [^.]{0,80}(?:position|role)[^.]{0,40}(?:application|applying))|thanks for applying|(?:we(?:'ve| have)? )?received your application|application (?:has been |was )?(?:received|submitted)|successfully submitted your application|your application (?:to|for|with) [^.]{0,80} (?:has been|was) (?:received|submitted)/i
const RECRUITER_WORDS = /position|role\b|opportunit|your (?:profile|application|resume|background)|candidate|hiring|recruit/i
const NOT_RECRUITER = /survey|feedback|unsubscribe|newsletter|webinar|view in browser/i
const GENERIC_SENDER = /team|careers?|talent|recruit(?:ing|ment|ers)?\b|\bhr\b|human resources|notification|no.?reply|do.?not.?reply|workday|support|jobs?\b|hiring|acquisition|system|admin|alert|info|service|bot\b|mailer|updates?|portal|applicant|university relations/i

const norm = (s: string): string => ' ' + s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' '
const titleKey = (s: string): string => s.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()
const head = (mail: MailItem, n: number): string => `${mail.subject}\n${mail.text.replace(/\s+/g, ' ').slice(0, n)}`

/** A sender that looks like a real person ("Jane Doe <jane.doe@acme.com>"), not a team or a system. */
export function isPersonSender(from: string): boolean {
  const name = senderName(from)
  const local = from.match(/<?([^<>\s@]+)@/)?.[1] || ''
  if (!name || GENERIC_SENDER.test(name) || GENERIC_SENDER.test(local) || /\d/.test(local.replace(/[._-]/g, ''))) return false
  return /^[A-Z][A-Za-z'’.-]+(?:,?\s+[A-Z][A-Za-z'’.-]+){1,3}$/.test(name)
}

// Wording that only promises or allows something ("if your qualifications match, we will contact you to schedule an interview").
const CONDITIONAL = /\b(?:if|may|might|should|whether|once|when|in case|could|would you)\b|will (?:be )?(?:contact|reach|in touch|get back)|we (?:will|may) (?:contact|reach|be in touch)|shortlisted|qualifications/i
const sentences = (t: string): string[] => t.split(/(?<=[.!?])\s+|\n+/).map(x => x.trim()).filter(Boolean)
/** True when a sentence that is not conditional matches `re`: a real invitation, not a promise of one. */
const real = (subject: string, body: string, re: RegExp): boolean => [subject, ...sentences(body)].some(x => re.test(x) && !CONDITIONAL.test(x))

/** What kind of status mail this is, or null when it is none (job alerts, unrelated mail). */
export function classifyMail(mail: MailItem): MailKind | null {
  if (ALERT_MAIL.test(mail.from)) return null
  const body = mail.text.replace(/[ \t]+/g, ' ').slice(0, 3000)
  const t = `${mail.subject}\n${body}`
  if (REJECT.test(t)) return 'rejection'
  if (real(mail.subject, body, OFFER)) return 'offer'
  if (real(mail.subject, body, ASSESS)) return 'assessment'
  if (real(mail.subject, body, INTERVIEW)) return 'interview'
  if (CLOSED.test(t)) return 'closed'
  if (CONFIRM.test(head(mail, 1500))) return 'confirmation'
  if (isPersonSender(mail.from) && RECRUITER_WORDS.test(t) && !NOT_RECRUITER.test(t)) return 'recruiter'
  return null
}

const domainLabels = (from: string): string[] => {
  const host = (from.match(/@([a-z0-9.-]+)/i)?.[1] || '').toLowerCase().split('.')
  return host.slice(0, Math.max(1, host.length - 1))
}

/** Does the mail name this job's company in its sender or subject (or, failing that, near the top of the body)? */
function companyHit(mail: MailItem, key: string, body: string): boolean {
  if (!key) return false
  const squashed = key.replace(/ /g, '')
  const local = (mail.from.match(/<?([^<>\s@]+)@/)?.[1] || '').toLowerCase().replace(/[^a-z0-9]/g, '')
  const hay = norm(`${mail.from} ${mail.subject}`)
  if (hay.includes(` ${key} `)) return true
  if (squashed.length >= 4 && [...domainLabels(mail.from), local].includes(squashed)) return true
  return body.includes(` ${key} `)
}

/**
 * The stored job a status mail is about: same company (named in the sender, the subject or the top of the body) AND the
 * job's title (or its requisition number) in the subject or body. With `loose`, a company that has exactly one candidate
 * job also matches without the title. Returns null when nothing fits well enough.
 */
export function matchJob(mail: MailItem, jobs: Job[], opts: { loose?: boolean } = {}): Job | null {
  const body = norm(mail.text.slice(0, 2500))
  const text = norm(`${mail.subject} ${mail.text.slice(0, 4000)}`)
  const sameCo = jobs.filter(j => j.status !== 'hidden' && companyHit(mail, companyKey(j.company), body))
  const hits = sameCo.filter(j => {
    const tk = titleKey(j.title)
    if (tk.length >= 6 && text.includes(` ${tk} `)) return true
    const req = j.id.split(':').pop() || ''
    return /\d{4,}/.test(req) && req.length >= 5 && text.includes(` ${req.toLowerCase()} `)
  })
  if (hits.length) return hits.sort((a, b) => titleKey(b.title).length - titleKey(a.title).length)[0]
  return opts.loose && sameCo.length === 1 ? sameCo[0] : null
}

const FRESH = new Set(['new', 'saved', 'tailored'])
export interface MailResult { kind: MailKind | null; job: Job | null; applied?: AppliedDecision; highlight?: MailHighlight }

/** Decides what one mail means for the stored jobs. Pure: the caller applies `applied` and keeps `highlight`. */
export function processMail(mail: MailItem, jobs: Job[]): MailResult {
  const kind = classifyMail(mail)
  if (!kind || kind === 'rejection') return { kind, job: null }
  const date = new Date(mail.at).toISOString().slice(0, 10)
  if (kind === 'confirmation') {
    const job = matchJob(mail, jobs)
    if (!job || !FRESH.has(job.status)) return { kind, job }
    return { kind, job, applied: { jobId: job.id, msgId: mail.id, note: `Marked applied from a confirmation email (${senderName(mail.from) || 'sender'}, ${date}): "${mail.subject.slice(0, 100)}"` } }
  }
  const job = matchJob(mail, jobs, { loose: true })
  return { kind, job, highlight: { id: mail.id, kind, from: mail.from, subject: mail.subject, at: new Date(mail.at).toISOString(), jobId: job?.id ?? null, company: job?.company || senderName(mail.from) } }
}

export const MAX_STATUS_AGE_DAYS = 30
const PHRASES = ['thank you for applying', 'thanks for applying', 'thank you for your application', 'received your application', 'application received', 'successfully submitted', 'thank you for your online submission',
  'position has been closed', 'no longer accepting applications', 'interview', 'schedule a call', 'next steps', 'assessment', 'hirevue', 'codesignal', 'hackerrank', 'offer letter', 'pleased to offer', 'your application', 'your profile', 'open position', 'opportunity']
const QUERY = `-in:chats -from:me -category:promotions -category:social (${PHRASES.map(p => `"${p}"`).join(' OR ')})`

export interface StatusRead { applied: AppliedDecision[]; highlights: MailHighlight[]; processed: string[]; complete: boolean; mails: number; capped: boolean }
export interface StatusOptions { seen?: Set<string>; stop?: () => boolean; budgetMs?: number; pauseMs?: number; cap?: number }

/**
 * Reads status mails received since `since` (ms; null = the last MAX_STATUS_AGE_DAYS days) and decides what each means for
 * `jobs` (the stored jobs). A job already decided in this read is not decided twice.
 */
export async function readStatusMails(jobs: Job[], since: number | null, opts: StatusOptions = {}): Promise<StatusRead> {
  const floor = Date.now() - MAX_STATUS_AGE_DAYS * 86400_000
  const q = `${QUERY} after:${Math.floor(Math.max(since ?? 0, floor) / 1000)}`
  const cap = opts.cap ?? 600
  const all = await searchAllIds(q, cap + 1)
  const ids = all.slice(0, cap).filter(id => !opts.seen?.has(id))
  const res: StatusRead = { applied: [], highlights: [], processed: [], complete: true, mails: 0, capped: all.length > cap }
  const done = new Set<string>()
  const deadline = Date.now() + (opts.budgetMs ?? 120_000)
  let failures = 0
  for (const id of ids) {
    if (opts.stop?.() || Date.now() > deadline) { res.complete = false; break }
    let mail: MailItem
    try { mail = await getMessage(id) } catch (e) {
      if (++failures > 15) throw e
      continue
    }
    await new Promise(r => setTimeout(r, opts.pauseMs ?? 120))
    res.mails++; res.processed.push(id)
    if (mail.at && mail.at < floor) continue
    let r: MailResult
    try { r = processMail(mail, jobs) } catch { continue }
    if (r.applied && !done.has(r.applied.jobId)) { done.add(r.applied.jobId); res.applied.push(r.applied) }
    if (r.highlight) res.highlights.push(r.highlight)
  }
  return res
}
