import { Trip } from './models';
import { formatPhone } from './phone';
import { rideTaken } from './payment';

export interface UnpaidRide {
  date: string;
  slot: Trip['slot'];
}

/** Rides this rider has already taken and not paid for, oldest first. */
export function unpaidRides(trips: Trip[], name: string, now = new Date()): UnpaidRide[] {
  const key = name.trim().toLowerCase();
  return trips
    .filter((t) => rideTaken(t, now) && t.riders.some((r) => r.name.trim().toLowerCase() === key && !r.paid))
    .map((t) => ({ date: t.date, slot: t.slot }))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.slot === 'MORNING' ? -1 : 1));
}

/** "Thu, 17 Dec – Morning" */
export function rideLabel(r: UnpaidRide): string {
  const [y, m, d] = r.date.split('-').map(Number);
  const day = new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day} – ${r.slot === 'MORNING' ? 'Morning' : 'Evening'}`;
}

/** "1,200" for 1200. */
export function formatAmount(amount: number): string {
  return amount.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export type ReminderAmount =
  | { mode: 'TOTAL'; total: number }
  | { mode: 'SAME'; rate: number }
  | { mode: 'EACH'; amounts: number[] };

/** Unpaid rides grouped by day: "Thu, 17 Dec – Morning & Evening". */
export function dayLines(rides: UnpaidRide[]): string[] {
  const days: { date: string; slots: string[] }[] = [];
  for (const r of rides) {
    const last = days[days.length - 1];
    const slot = r.slot === 'MORNING' ? 'Morning' : 'Evening';
    if (last?.date === r.date) last.slots.push(slot);
    else days.push({ date: r.date, slots: [slot] });
  }
  return days.map((d) => `${rideLabel({ date: d.date, slot: 'MORNING' }).split(' – ')[0]} – ${d.slots.join(' & ')}`);
}

/** Total to ask for, or null while the amount isn't filled in properly. */
export function reminderTotal(rides: UnpaidRide[], amount: ReminderAmount): number | null {
  let total: number;
  if (amount.mode === 'TOTAL') total = amount.total;
  else if (amount.mode === 'SAME') total = amount.rate * rides.length;
  else {
    if (amount.amounts.length !== rides.length || amount.amounts.some((a) => !Number.isFinite(a) || a < 0)) return null;
    total = amount.amounts.reduce((a, b) => a + b, 0);
  }
  return Number.isFinite(total) && total > 0 ? Math.round(total * 100) / 100 : null;
}

export function reminderText(opts: {
  rider: string;
  rides: UnpaidRide[];
  amount: ReminderAmount;
  payTo: string | null;
  from: string;
}): string {
  const first = opts.rider.trim().split(/\s+/)[0] || opts.rider;
  const n = opts.rides.length;
  const total = reminderTotal(opts.rides, opts.amount) ?? 0;
  const a = opts.amount;
  const list =
    a.mode === 'EACH'
      ? opts.rides.map((r, i) => `• ${rideLabel(r)}: ₹${Number.isFinite(a.amounts[i]) ? formatAmount(a.amounts[i]) : '…'}`)
      : dayLines(opts.rides).map((l) => `• ${l}`);
  const ok = reminderTotal(opts.rides, opts.amount) !== null;
  const amountLine = !ok
    ? 'Amount: ₹… (enter the amount above)'
    : a.mode === 'TOTAL'
      ? `Amount: ₹${formatAmount(total)}`
      : a.mode === 'SAME'
        ? `Amount: ${n} ${n === 1 ? 'ride' : 'rides'} × ₹${formatAmount(a.rate)} = ₹${formatAmount(total)}`
        : `Total: ₹${formatAmount(total)}`;
  return [
    `Hi ${first} 👋`,
    'Gentle reminder about our office rides 🚗',
    '',
    n === 1 ? 'You have 1 ride to pay for:' : `You have ${n} rides to pay for:`,
    ...list,
    '',
    amountLine,
    '',
    opts.payTo
      ? `Please pay to my number ${formatPhone(opts.payTo)} (GPay / PhonePe / any UPI).`
      : 'Please pay me on GPay / PhonePe / any UPI.',
    '',
    `Thank you! – ${opts.from}`,
  ].join('\n');
}

/** wa.me wants the number with country code and digits only. 10-digit numbers are taken as Indian (+91). */
export function whatsappNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return '91' + digits;
  if (digits.length === 11 && digits.startsWith('0')) return '91' + digits.slice(1);
  return digits;
}

export function whatsappLink(phone: string, text: string): string {
  return `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(text)}`;
}

