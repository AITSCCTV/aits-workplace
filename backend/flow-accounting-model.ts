export const ACCOUNTING_KINDS = ['tax-invoices', 'receipts', 'cash-invoices', 'billing-notes'] as const;
export type AccountingKind = typeof ACCOUNTING_KINDS[number];
const TYPES: Record<AccountingKind, string> = { 'tax-invoices': '7', receipts: '9', 'cash-invoices': '35', 'billing-notes': '5' };
type Payment = { id: string; amount: number; paidAt: string | null };
export type AccountingDocument = { key: string; kind: AccountingKind; amount: number; status: string; parents: string[]; receiptLinked: boolean; payments: Payment[]; issue: number };
const money = (value: unknown) => { const n = Number(value); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
function paymentDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(value)) return null;
  const date = value.slice(0, 10);
  if (!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) return null;
  // FlowAccount date-only / timezone-free accounting dates are Bangkok dates.
  const text = value.length === 10 ? value + 'T00:00:00+07:00' : /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? value : value + '+07:00';
  const ms = Date.parse(text); return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
export function normalizeAccountingDocument(kind: AccountingKind, raw: any): AccountingDocument {
  const id = String(raw.documentId ?? '');
  if (!/^\d+$/.test(id)) throw new Error('Invalid accounting document ID');
  const status = String(raw.statusString ?? '');
  if (!status) throw new Error('Missing accounting status');
  const parents = new Set<string>();
  for (const ref of raw.referencedByMe ?? []) {
    if (String(ref.documentId) === id && /^\d+$/.test(String(ref.referenceId)) && /^\d+$/.test(String(ref.referenceDocumentType))) parents.add(`${ref.referenceDocumentType}:${ref.referenceId}`);
  }
  const receiptLinked = (raw.referencedToMe ?? []).some((ref: any) => String(ref.documentType) === '9' && String(ref.referenceId) === id);
  const active = ![true, 1, 'true', '1'].includes(raw.isDelete) && ['paid', 'invoiceReceived', 'invoiceDelivered', 'approved', 'approvedAndProcessed', 'received'].includes(status);
  const p = raw.payments ?? {}; const collected = money(p.collected);
  let payments: Payment[] = []; let issue = 0;
  if (active && kind !== 'billing-notes' && collected > 0) {
    const channels = Array.isArray(p.paymentChannels) ? p.paymentChannels.filter((c: any) => money(c.collected) > 0) : [];
    if (channels.length) {
      const sum = channels.reduce((n: number, c: any) => n + money(c.collected), 0);
      if (Math.abs(sum - collected) > 0.02) issue = 1;
      else payments = channels.map((c: any, i: number) => ({ id: String(c.id || i), amount: money(c.collected), paidAt: paymentDate(c.paymentDate) }));
      if (new Set(payments.map(c => c.id)).size !== payments.length) throw new Error('Duplicate payment channel ID');
    } else payments = [{ id: 'total', amount: collected, paidAt: paymentDate(p.paymentDate) }];
  }
  return { key: `${TYPES[kind]}:${id}`, kind, status: active ? status : 'excluded', amount: money(raw.grandTotal), parents: [...parents], receiptLinked, payments, issue };
}
export function reconcileAccountingDocuments(documents: AccountingDocument[]) {
  const byKey = new Map(documents.map(d => [d.key, d]));
  if (byKey.size !== documents.length) throw new Error('Duplicate accounting documents');
  const ancestors = (doc: AccountingDocument) => {
    const keys = new Set<string>([doc.key]); const pending = [...doc.parents];
    while (pending.length) { const key = pending.pop()!; if (keys.has(key)) continue; keys.add(key); pending.push(...(byKey.get(key)?.parents ?? [])); }
    return [...keys];
  };
  // A receipt owns its payment even when the originating invoice repeats it.
  const receiptAncestors = new Set(documents.filter(d => d.kind === 'receipts').flatMap(d => ancestors(d).filter(k => k !== d.key)));
  const payments: { key: string; documentKey: string; amount: number; settledAmount: number; paidAt: string | null; ancestors: string[] }[] = [];
  let issues = 0;
  for (const doc of documents) {
    if (doc.receiptLinked || receiptAncestors.has(doc.key)) continue;
    issues += doc.issue;
    const sum = doc.payments.reduce((n, p) => n + p.amount, 0);
    for (const p of doc.payments) payments.push({ key: `${doc.key}:${p.id}`, documentKey: doc.key, amount: p.amount,
      settledAmount: doc.status === 'paid' && sum > 0 ? doc.amount * p.amount / sum : p.amount,
      paidAt: p.paidAt, ancestors: ancestors(doc) });
  }
  return { documents, payments, issues };
}

