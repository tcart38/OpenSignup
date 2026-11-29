import type { SignupStatus } from '@/schemas/signups';
import type { SlotFieldDefinition } from '@/schemas/slot-fields';
import type { SlotStatus } from '@/schemas/slots';

export interface OwnCommitment {
  slotId: string;
  editUrl: string;
}

export interface SignupViewSlot {
  id: string;
  ref: string;
  values: Record<string, unknown>;
  slotAt: string | null;
  /**
   * Whether `slotAt` carries a time someone entered. False when `slotAt` is
   * null, and for a date-only slot, whose `slotAt` is the noon-UTC anchor (see
   * `extractSlotAt`), not a time of day. Decided on the server by
   * `slotTimeOfDay`, the rule that built `slotAt`.
   */
  hasTime: boolean;
  capacity: number | null;
  status: SlotStatus;
  committed: number;
  /**
   * Who has signed up, in sign-up order, with the places each holds. Empty
   * where the page has no names to show (the organizer's preview, the
   * homepage showcase) or nobody has signed up yet.
   */
  names: { name: string; quantity: number }[];
}

export interface SignupViewField {
  ref: string;
  label: string;
  fieldType: SlotFieldDefinition['fieldType'];
  /** A List field's choices, whose order its groups follow, when known. */
  config?: SlotFieldDefinition['config'];
}

export interface SignupViewSignup {
  title: string;
  description: string;
  status: SignupStatus;
  /** The signup's `requireEmail` and `sendReminders` settings, which
   *  `toSignupViewSignup` fills from its settings. Only the live page's form
   *  reads them. */
  requireEmail: boolean;
  sendReminders: boolean;
  /** The signup's `findByEmail` setting: whether the page offers "find my signup". */
  findByEmail: boolean;
}
