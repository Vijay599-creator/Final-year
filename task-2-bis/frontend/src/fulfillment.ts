export const fulfillmentLabels = {
  READY: 'Ready for printing',
  QUEUED: 'Queued for printing',
  PRINTED: 'Printed',
  HANDED_OVER: 'Handed over',
  DELIVERED: 'Delivered',
};
export type FulfillmentStatus = keyof typeof fulfillmentLabels;

export type FulfillmentCard = {
  reference: string;
  memberName: string;
  receiverReference: string;
  familyReference: string;
  district: string;
  status: FulfillmentStatus | 'DEACTIVATED';
  printBatch: string | null;
  printedOn: string | null;
  handoverBatch: string | null;
  handedOverOn: string | null;
  agentName: string | null;
  agentContact: string | null;
};

export function todayInIndia() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', dateStyle: 'short' }).format(new Date());
}
