import { ProposalManager, type ProposalConfig } from '@/components/ProposalManager';

const CONFIG: ProposalConfig = {
  endpoint: '/admin/calls-for-papers',
  resourceType: 'CALL_FOR_PAPERS',
  title: 'Calls for Papers',
  noun: 'call for papers',
  supervisoryTitle: 'Calls for Papers Review & Supervision',
  supervisoryNote:
    "Supervisory mode: calls for papers belong to each journal's Chief Editor. Review submissions in the Supervisory Review Center.",
  allowPublisherWide: true,
};

export default function CallsForPapersAdminPage() {
  return <ProposalManager config={CONFIG} />;
}
