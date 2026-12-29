import type { ManuscriptStatus } from '@ijfma/shared-types';

export interface FeedbackReviewItem {
  id: string;
  referenceCode: string;
  journal: { id: string; name: string; acronym: string };
  resourceType: string;
  resourceId: string;
  resourceTitle: string;
  currentVersion: number;
  status: string;
  priority: string;
  deadline: string | null;
  decisionReason: string | null;
  updatedAt: string;
  comments: Array<{
    id: string;
    fieldPath: string | null;
    body: string;
    authorRole: string;
    authorName: string;
    isResolved: boolean;
    createdAt: string;
  }>;
}

export interface JournalAnalyticsPayload {
  journal: { id: string; name: string; acronym: string; status: string };
  kpis: {
    totalManuscripts: number;
    underReview: number;
    decisionPending: number;
    revisionRequested: number;
    accepted: number;
    rejected: number;
    publishedArticles: number;
    teamMembers: number;
    activeReviews: number;
    overdueReviews: number;
    avgReviewTurnaroundDays: number | null;
    avgTimeToFirstDecisionDays: number | null;
  };
  submissionsTrend: Array<{ month: string; count: number }>;
  statusDistribution: Array<{ status: string; count: number }>;
}

export interface ManuscriptRow {
  id: string;
  manuscriptNumber: string;
  title: string;
  status: ManuscriptStatus;
  journal: { id: string; acronym: string; name: string };
  author: { fullName: string; email: string };
  assignedEditor: { id: string; fullName: string } | null;
  reviewerCount: number;
  submittedReviews: number;
}

export interface JournalOption {
  id: string;
  name: string;
  acronym: string;
  slug?: string;
  isPublic?: boolean;
}

export interface TeamMember {
  assignmentId: string;
  userId: string;
  roleName: string | null;
  designation: string | null;
  status: string;
  isActive: boolean;
  appointmentStart: string | null;
  appointmentEnd: string | null;
  permissionsOverride: Record<string, boolean> | null;
  user: { fullName: string; email: string; institution: string | null };
}

export interface OperationalProfile {
  id: string;
  name: string;
  acronym: string;
  issnPrint: string | null;
  issnOnline: string | null;
  status: string;
  shortDescription: string | null;
  fullDescription: string | null;
  aims: string | null;
  scope: string | null;
  editorialEmail: string | null;
  contactInfo: string | null;
  submissionInstructions: string | null;
  submissionNotice: string | null;
}

export interface ReviewerPoolItem {
  id: string;
  fullName: string;
  email: string;
  institution: string | null;
  country: string | null;
  researchInterests: string[];
  activeWorkload: number;
  maxActiveReviews: number;
}
