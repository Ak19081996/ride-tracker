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

export function reminderText(opts: {
  rider: string;
  rides: UnpaidRide[];
  amount: number;
  payTo: string | null;
  from: string;
}): string {
  const first = opts.rider.trim().split(/\s+/)[0] || opts.rider;
  const n = opts.rides.length;
  const lines = [
    `Hi ${first} 👋`,
    'Gentle reminder about our office rides 🚗',
    '',
    n === 1 ? 'You have 1 ride to pay for:' : `You have ${n} rides to pay for:`,
    ...opts.rides.map((r) => `• ${rideLabel(r)}`),
    '',
    `Amount: ₹${formatAmount(opts.amount)}`,
    '',
    opts.payTo
      ? `Please pay to my number ${formatPhone(opts.payTo)} (GPay / PhonePe / any UPI).`
      : 'Please pay me on GPay / PhonePe / any UPI.',
    '',
    `Thank you! – ${opts.from}`,
  ];
  return lines.join('\n');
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

