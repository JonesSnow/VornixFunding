/**
 * VORNIX Payment Service
 * Payment state helpers only. No checkout, provider or webhook integration is enabled.
 */

import { PaymentStatus } from '@/types';

// Re-export for convenience
export { PaymentStatus };

export interface PaymentEvent {
  type: 'CONFIRMED' | 'UNDERPAID' | 'OVERPAID' | 'EXPIRED' | 'FAILED' | 'REFUNDED' | 'COMPLETED';
  amount: number;
  currency: string;
  timestamp: Date;
  providerReference?: string;
  notes?: string;
}

export interface PaymentState {
  id: string;
  orderId: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  createdAt: Date;
  updatedAt: Date;
  confirmedAt?: Date;
  refundedAt?: Date;
  completedAt?: Date;
  expiredAt?: Date;
  failureReason?: string;
  providerPaymentId?: string;
}

export class PaymentStateMachine {
  private state: PaymentStatus;
  private readonly transitions: Record<PaymentStatus, PaymentStatus[]> = {
    [PaymentStatus.CREATED]: [PaymentStatus.PENDING],
    [PaymentStatus.PENDING]: [
      PaymentStatus.CONFIRMED,
      PaymentStatus.UNDERPAID,
      PaymentStatus.OVERPAID,
      PaymentStatus.EXPIRED,
      PaymentStatus.FAILED,
    ],
    [PaymentStatus.CONFIRMED]: [
      PaymentStatus.UNDERPAID,
      PaymentStatus.OVERPAID,
      PaymentStatus.EXPIRED,
      PaymentStatus.FAILED,
      PaymentStatus.REFUNDED,
      PaymentStatus.COMPLETED,
    ],
    [PaymentStatus.UNDERPAID]: [PaymentStatus.CONFIRMED, PaymentStatus.REFUNDED, PaymentStatus.COMPLETED],
    [PaymentStatus.OVERPAID]: [PaymentStatus.COMPLETED],
    [PaymentStatus.EXPIRED]: [PaymentStatus.REFUNDED],
    [PaymentStatus.FAILED]: [PaymentStatus.REFUNDED],
    [PaymentStatus.REFUNDED]: [PaymentStatus.COMPLETED],
    [PaymentStatus.COMPLETED]: [], // Terminal state
    [PaymentStatus.DISPUTED]: [PaymentStatus.REFUNDED, PaymentStatus.COMPLETED],
  };

  constructor(initialStatus: PaymentStatus = PaymentStatus.CREATED) {
    this.state = initialStatus;
  }

  getCurrentState(): PaymentStatus {
    return this.state;
  }

  isValidTransition(newState: PaymentStatus): boolean {
    const allowedTransitions = this.transitions[this.state] || [];
    return allowedTransitions.includes(newState);
  }

  transition(_newState: PaymentStatus, _event: PaymentEvent): boolean {
    void _event;
    if (!this.isValidTransition(_newState)) {
      return false;
    }
    this.state = _newState;
    return true;
  }

  isTerminal(): boolean {
    return this.state === PaymentStatus.COMPLETED ||
           this.state === PaymentStatus.REFUNDED ||
           this.state === PaymentStatus.EXPIRED ||
           this.state === PaymentStatus.FAILED;
  }

  canTriggerAllocation(): boolean {
    return this.state === PaymentStatus.COMPLETED;
  }
}

// Get current payment status
export function getPaymentStatus(state: PaymentState): PaymentStatus {
  return state.status;
}

// Check if payment can be refunded
export function canRefund(state: PaymentState): boolean {
  return [
    PaymentStatus.PENDING,
    PaymentStatus.CONFIRMED,
    PaymentStatus.UNDERPAID,
    PaymentStatus.OVERPAID,
  ].includes(state.status) && !state.completedAt && !state.refundedAt;
}

// Check if payment is fully processed
export function isPaymentComplete(state: PaymentState): boolean {
  return state.status === PaymentStatus.COMPLETED ||
         state.status === PaymentStatus.REFUNDED;
}
