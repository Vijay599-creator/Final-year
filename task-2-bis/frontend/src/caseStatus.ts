const labels: Record<string, string> = {
  AUTO_APPROVED: 'Auto-approved',
  PENDING_ISA: 'Pending ISA review',
  PENDING_SHA: 'Pending SHA review',
  ISA_APPROVED: 'Approved by ISA',
  SHA_APPROVED: 'Approved by SHA',
  REJECTED: 'Rejected by SHA',
};
export type CaseKind = 'BENEFICIARY_EKYC' | 'IDENTITY_LINK' | 'FAMILY_ADDITION';
export const caseKinds: Record<CaseKind, string> = {
  BENEFICIARY_EKYC: 'Beneficiary e-KYC',
  IDENTITY_LINK: 'Identity link',
  FAMILY_ADDITION: 'Family addition',
};

export function caseStatus(status: string) {
  return labels[status] ?? status;
}
