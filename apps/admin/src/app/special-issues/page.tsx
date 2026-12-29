import { ProposalManager, type ProposalConfig } from '@/components/ProposalManager';

const CONFIG: ProposalConfig = {
  endpoint: '/admin/special-issues',
  resourceType: 'SPECIAL_ISSUE',
  title: 'Special Issues',
  noun: 'special issue',
  supervisoryTitle: 'Special Issue Review & Supervision',
  supervisoryNote:
    "Supervisory mode: special issue proposals belong to each journal's Chief Editor and Guest Editors. Review submitted proposals in the Supervisory Review Center.",
  allowPublisherWide: false,
};

export default function SpecialIssuesAdminPage() {
  return <ProposalManager config={CONFIG} />;
}
