import type { RecurrenceRule, Transaction } from '../types/expense';
import { getLocalDateString } from './timezone';

const dueDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric'
});

export const WEEKDAYS = [
  { value: 0, label: 'Sunday', short: 'Sun' },
  { value: 1, label: 'Monday', short: 'Mon' },
  { value: 2, label: 'Tuesday', short: 'Tue' },
  { value: 3, label: 'Wednesday', short: 'Wed' },
  { value: 4, label: 'Thursday', short: 'Thu' },
  { value: 5, label: 'Friday', short: 'Fri' },
  { value: 6, label: 'Saturday', short: 'Sat' },
];

export function getOrdinalSuffix(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dayStr = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dayStr}`;
}

export function computeNextDueDate(
  baseDateStr: string, 
  rule: RecurrenceRule, 
  dayOfWeek?: number, 
  dayOfMonth?: number
): string {
  if (!rule || rule === 'none' || rule === 'as_needed') return baseDateStr;

  const [year, month, day] = baseDateStr.split('-').map(Number);
  const d = new Date(year, month - 1, day);

  switch (rule) {
    case 'daily':
      d.setDate(d.getDate() + 1);
      return formatDate(d);

    case 'weekly': {
      if (dayOfWeek !== undefined && dayOfWeek >= 0 && dayOfWeek <= 6) {
        const curDay = d.getDay();
        let add = (dayOfWeek - curDay + 7) % 7;
        if (add === 0) add = 7;
        d.setDate(d.getDate() + add);
      } else {
        d.setDate(d.getDate() + 7);
      }
      return formatDate(d);
    }

    case 'biweekly': {
      if (dayOfWeek !== undefined && dayOfWeek >= 0 && dayOfWeek <= 6) {
        const curDay = d.getDay();
        let add = (dayOfWeek - curDay + 7) % 7;
        if (add === 0) add = 14;
        else add += 7;
        d.setDate(d.getDate() + add);
      } else {
        d.setDate(d.getDate() + 14);
      }
      return formatDate(d);
    }

    case 'monthly': {
      const targetDay = dayOfMonth !== undefined ? dayOfMonth : day;
      const nextMonth0Indexed = d.getMonth() + 1;
      const targetYear = d.getFullYear() + Math.floor(nextMonth0Indexed / 12);
      const targetMonth = nextMonth0Indexed % 12;
      const maxDays = new Date(targetYear, targetMonth + 1, 0).getDate();
      const clampedDay = Math.min(targetDay, maxDays);
      return formatDate(new Date(targetYear, targetMonth, clampedDay));
    }

    case 'yearly': {
      const targetYear = d.getFullYear() + 1;
      const targetMonth = d.getMonth();
      const targetDay = dayOfMonth !== undefined ? dayOfMonth : day;
      const maxDays = new Date(targetYear, targetMonth + 1, 0).getDate();
      const clampedDay = Math.min(targetDay, maxDays);
      return formatDate(new Date(targetYear, targetMonth, clampedDay));
    }

    default:
      return baseDateStr;
  }
}

export function calculateInitialDueDate(
  baseDateStr: string,
  rule: RecurrenceRule,
  dayOfWeek?: number,
  dayOfMonth?: number
): string {
  if (!rule || rule === 'none' || rule === 'as_needed') return baseDateStr;

  const [year, month, day] = baseDateStr.split('-').map(Number);
  const d = new Date(year, month - 1, day);

  if (rule === 'weekly' && dayOfWeek !== undefined) {
    const curDay = d.getDay();
    let add = (dayOfWeek - curDay + 7) % 7;
    if (add === 0) add = 7;
    d.setDate(d.getDate() + add);
    return formatDate(d);
  }

  if (rule === 'biweekly' && dayOfWeek !== undefined) {
    const curDay = d.getDay();
    let add = (dayOfWeek - curDay + 7) % 7;
    if (add === 0) add = 14;
    d.setDate(d.getDate() + add);
    return formatDate(d);
  }

  if (rule === 'monthly' && dayOfMonth !== undefined) {
    if (day < dayOfMonth) {
      // Due in the current month on dayOfMonth
      const maxDays = new Date(year, month, 0).getDate();
      const clampedDay = Math.min(dayOfMonth, maxDays);
      return formatDate(new Date(year, month - 1, clampedDay));
    } else {
      // Due in next month on dayOfMonth
      return computeNextDueDate(baseDateStr, 'monthly', undefined, dayOfMonth);
    }
  }

  return computeNextDueDate(baseDateStr, rule, dayOfWeek, dayOfMonth);
}

export function getNextFutureDueDate(
  baseDateStr: string, 
  rule: RecurrenceRule, 
  dayOfWeek?: number, 
  dayOfMonth?: number,
  referenceDateStr?: string,
  nowTime?: number | Date
): string {
  if (!rule || rule === 'none' || rule === 'as_needed') return baseDateStr;
  const todayStr = referenceDateStr || getLocalDateString(nowTime);
  let cur = baseDateStr;
  let count = 0;
  while (cur < todayStr && count < 100) {
    const next = computeNextDueDate(cur, rule, dayOfWeek, dayOfMonth);
    if (next <= cur) break;
    cur = next;
    count++;
  }
  return cur;
}

export function getRecurrenceDueInfo(
  dueDateStr?: string, 
  referenceDateStr?: string,
  nowTime?: number | Date
) {
  if (!dueDateStr) return null;

  const todayStr = referenceDateStr || getLocalDateString(nowTime);
  const [tY, tM, tD] = todayStr.split('-').map(Number);
  const [dY, dM, dD] = dueDateStr.split('-').map(Number);

  const today = new Date(tY, tM - 1, tD);
  const due = new Date(dY, dM - 1, dD);

  const diffTime = due.getTime() - today.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  return {
    diffDays,
    isOverdue: diffDays < 0,
    isDueToday: diffDays === 0,
    isDueSoon: diffDays > 0 && diffDays <= 7,
    formattedDueDate: dueDateFormatter.format(due)
  };
}

export function formatRecurrenceLabel(
  rule?: RecurrenceRule, 
  dayOfWeek?: number, 
  dayOfMonth?: number
): string {
  switch (rule) {
    case 'daily':
      return 'Daily';
    case 'weekly':
      return dayOfWeek !== undefined && WEEKDAYS[dayOfWeek] 
        ? `Weekly every ${WEEKDAYS[dayOfWeek].label}` 
        : 'Weekly';
    case 'biweekly':
      return dayOfWeek !== undefined && WEEKDAYS[dayOfWeek] 
        ? `Every 2 weeks on ${WEEKDAYS[dayOfWeek].label}` 
        : 'Every 2 Weeks';
    case 'monthly':
      return dayOfMonth !== undefined 
        ? `Monthly on the ${getOrdinalSuffix(dayOfMonth)}` 
        : 'Monthly';
    case 'yearly':
      return dayOfMonth !== undefined
        ? `Yearly on ${getOrdinalSuffix(dayOfMonth)}`
        : 'Yearly';
    case 'as_needed':
      return 'As Needed (No Fixed Schedule)';
    default:
      return 'Does not repeat';
  }
}

/**
 * Checks whether a description or template contains an embedded amount placeholder ({amount})
 * or dollar amount pattern (e.g. "paid 783.27$ weekly salary to bank account").
 */
export function hasEmbeddedAmountTemplate(text?: string): boolean {
  if (!text) return false;
  if (text.includes('{amount}')) return true;
  return /(?:^|\s)\d+(?:\.\d+)?\$|\$\d+(?:\.\d+)?(?:\s|$)/i.test(text);
}

/**
 * Converts a description with an embedded dollar amount into a reusable {amount} template.
 * e.g. "paid 783.27$ weekly salary to bank account"
 *   -> "paid {amount}$ weekly salary to bank account"
 */
export function extractDescriptionTemplate(description: string): string | undefined {
  if (!description) return undefined;
  if (description.includes('{amount}')) return description;
  if (/(?:^|\s)\d+(?:\.\d+)?\$/i.test(description)) {
    return description.replace(/(\d+(?:\.\d+)?)(\$)/, '{amount}$2');
  }
  if (/\$\d+(?:\.\d+)?/i.test(description)) {
    return description.replace(/(\$)(\d+(?:\.\d+)?)/, '$1{amount}');
  }
  return undefined;
}

/**
 * Extracts a numeric amount string from a description containing a dollar figure.
 * e.g. "paid 783.27$ weekly salary to bank account" -> "783.27"
 */
export function extractAmountFromDescription(description: string): string | null {
  if (!description) return null;
  const matchAfter = description.match(/(?:^|\s)(\d+(?:\.\d+)?)\$/);
  if (matchAfter) return matchAfter[1];
  const matchBefore = description.match(/\$(\d+(?:\.\d+)?)(?:\s|$)/);
  if (matchBefore) return matchBefore[1];
  return null;
}

/**
 * Populates a templated description (or description with an embedded dollar figure)
 * with the provided amount. Leaves non-templated descriptions (e.g. "paid to friend") untouched.
 */
export function formatTemplatedDescription(
  templateOrDescription: string,
  amountInput: string | number,
  fallbackAmount?: number | string
): string {
  if (!templateOrDescription) return '';
  const rawInput = typeof amountInput === 'number' ? String(amountInput) : amountInput.trim();
  const replacement = rawInput !== ''
    ? rawInput
    : (fallbackAmount !== undefined && fallbackAmount !== '' ? String(fallbackAmount) : '{amount}');

  if (templateOrDescription.includes('{amount}')) {
    return templateOrDescription.replace(/\{amount\}/g, replacement);
  }

  if (/(?:^|\s)\d+(?:\.\d+)?\$/i.test(templateOrDescription)) {
    return templateOrDescription.replace(/(\d+(?:\.\d+)?)(\$)/, `${replacement}$2`);
  }

  if (/\$\d+(?:\.\d+)?/i.test(templateOrDescription)) {
    return templateOrDescription.replace(/(\$)(\d+(?:\.\d+)?)/, `$1${replacement}`);
  }

  return templateOrDescription;
}

/**
 * Normalizes a transaction description/template into a stable group key for recurring matching
 * so variable-amount entries (e.g. "paid 783.27$ weekly salary..." and "paid 835.12$ weekly salary...")
 * map to the same recurring series.
 */
export function normalizeRecurringKey(description: string, descriptionTemplate?: string): string {
  const source = (descriptionTemplate || description || '').trim();
  if (!source) return '';
  const templated = extractDescriptionTemplate(source) || source;
  return templated.trim().toLowerCase();
}

/**
 * Formats frequency badge according to Stitch design:
 * e.g. "Weekly • Sun", "Monthly • 2nd", "Bi-weekly • Wed", "Monthly • 12th"
 */
export function formatFrequencyBadge(
  rule?: RecurrenceRule,
  dayOfWeek?: number,
  dayOfMonth?: number
): string {
  if (!rule || rule === 'none') return 'Once';
  if (rule === 'as_needed') return 'As Needed';
  if (rule === 'daily') return 'Daily';

  if (rule === 'weekly') {
    if (dayOfWeek !== undefined && WEEKDAYS[dayOfWeek]) {
      return `Weekly • ${WEEKDAYS[dayOfWeek].short}`;
    }
    return 'Weekly';
  }

  if (rule === 'biweekly') {
    if (dayOfWeek !== undefined && WEEKDAYS[dayOfWeek]) {
      return `Bi-weekly • ${WEEKDAYS[dayOfWeek].short}`;
    }
    return 'Bi-weekly';
  }

  if (rule === 'monthly') {
    if (dayOfMonth !== undefined) {
      return `Monthly • ${getOrdinalSuffix(dayOfMonth)}`;
    }
    return 'Monthly';
  }

  if (rule === 'yearly') {
    if (dayOfMonth !== undefined) {
      return `Yearly • ${getOrdinalSuffix(dayOfMonth)}`;
    }
    return 'Yearly';
  }

  return formatRecurrenceLabel(rule, dayOfWeek, dayOfMonth);
}

/**
 * Formats relative due countdown indicator:
 * e.g. "In 4d • Nov 1, 2026", "Due Today • Oct 31, 2026", "Overdue (2d) • Oct 29, 2026"
 */
export function formatDueCountdown(
  dueInfo: ReturnType<typeof getRecurrenceDueInfo>
): { text: string; status: 'today' | 'overdue' | 'soon' | 'future' } | null {
  if (!dueInfo) return null;

  if (dueInfo.isDueToday) {
    return {
      text: `Due Today • ${dueInfo.formattedDueDate}`,
      status: 'today'
    };
  }

  if (dueInfo.isOverdue) {
    return {
      text: `Overdue (${Math.abs(dueInfo.diffDays)}d) • ${dueInfo.formattedDueDate}`,
      status: 'overdue'
    };
  }

  return {
    text: `In ${dueInfo.diffDays}d • ${dueInfo.formattedDueDate}`,
    status: dueInfo.isDueSoon ? 'soon' : 'future'
  };
}

/**
 * Checks whether a completed transaction for the given normalized recurring key
 * already exists on the specified target date (YYYY-MM-DD).
 */
export function hasExistingRecurringPaymentOnDate(
  transactions: ReadonlyArray<Pick<Transaction, 'date' | 'description' | 'descriptionTemplate' | 'status'>>,
  recurringKey: string,
  targetDate: string
): boolean {
  if (!recurringKey || !targetDate) return false;
  return transactions.some(
    t =>
      (!t.status || t.status === 'completed') &&
      t.date === targetDate &&
      normalizeRecurringKey(t.description, t.descriptionTemplate) === recurringKey
  );
}

/**
 * Reconciles a recurring item's effective due date against completed payments:
 * 1. If the stored due date jumped ahead of 1 cycle from the latest payment, pull it back.
 * 2. If a completed payment was already made on or after the due date, advance to 1 cycle
 *    after that latest payment so a stale due date never stays stuck as overdue.
 * 3. If a completed payment already exists on the resulting due date, advance past any
 *    already-paid due dates so the item does not falsely show as unpaid/overdue.
 */
export function reconcileEffectiveDueDate(
  baseDueDate: string,
  rule: RecurrenceRule,
  completedDates?: ReadonlySet<string>,
  latestPaymentDate?: string,
  dayOfWeek?: number,
  dayOfMonth?: number
): string {
  if (!baseDueDate || !rule || rule === 'none' || rule === 'as_needed') {
    return baseDueDate;
  }

  let effectiveDueDate = baseDueDate;

  if (latestPaymentDate) {
    const expectedNextFromPayment = computeNextDueDate(
      latestPaymentDate,
      rule,
      dayOfWeek,
      dayOfMonth
    );
    if (effectiveDueDate > expectedNextFromPayment || latestPaymentDate >= effectiveDueDate) {
      effectiveDueDate = expectedNextFromPayment;
    }
  }

  if (completedDates && completedDates.size > 0) {
    let guard = 0;
    while (completedDates.has(effectiveDueDate) && guard < 52) {
      const next = computeNextDueDate(effectiveDueDate, rule, dayOfWeek, dayOfMonth);
      if (next <= effectiveDueDate) break;
      effectiveDueDate = next;
      guard++;
    }
  }

  return effectiveDueDate;
}

/**
 * Builds a new completed transaction cloned from `tx` for the given `targetDate` (YYYY-MM-DD),
 * optionally overriding `amount` and/or `description`,
 * and recalculating `nextDueDate` relative to `targetDate` when `tx` has a scheduled recurrence.
 */
export function buildRepeatedTransaction(
  tx: Transaction,
  targetDate: string,
  nowMs: number = Date.now(),
  overrideAmount?: number,
  overrideDescription?: string
): Transaction {
  const isWeek = tx.recurrence === 'weekly' || tx.recurrence === 'biweekly';
  const isMonth = tx.recurrence === 'monthly';
  const isScheduled = tx.recurrence && tx.recurrence !== 'none' && tx.recurrence !== 'as_needed';

  const hasOverrideAmount = overrideAmount !== undefined && Number.isFinite(overrideAmount) && overrideAmount >= 0;
  const finalAmount = hasOverrideAmount ? overrideAmount : tx.amount;

  const trimmedOverrideDesc = overrideDescription?.trim();
  const hasExplicitDescChange = Boolean(trimmedOverrideDesc && trimmedOverrideDesc !== tx.description);
  const finalDescription = hasExplicitDescChange
    ? trimmedOverrideDesc!
    : hasOverrideAmount && (tx.descriptionTemplate || hasEmbeddedAmountTemplate(tx.description))
      ? formatTemplatedDescription(tx.descriptionTemplate || tx.description, finalAmount, tx.amount)
      : tx.description;

  return {
    ...tx,
    id: 'tx-' + nowMs,
    date: targetDate,
    amount: finalAmount,
    description: finalDescription,
    status: 'completed',
    nextDueDate: isScheduled
      ? computeNextDueDate(
          targetDate,
          tx.recurrence!,
          isWeek ? tx.recurrenceDayOfWeek : undefined,
          isMonth ? tx.recurrenceDayOfMonth : undefined
        )
      : undefined,
    createdAt: nowMs
  };
}
