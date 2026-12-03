import type { JobStatus } from '../../shared/types'

export const NEEDS_YOU = 'Needs you'
export const STATUS_LABEL: Record<JobStatus, string> = { new: 'New', saved: 'Saved', tailored: 'Tailored', applied: 'Applied', interview: 'Interview', offer: 'Offer', rejected: 'Rejected', hidden: 'Hidden' }
