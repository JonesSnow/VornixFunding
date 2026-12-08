/**
 * VORNIX Payment State Machine Tests
 */

import { describe, it, expect } from 'vitest';
import { PaymentStateMachine, PaymentStatus } from '@/lib/services/payment';

describe('PaymentStateMachine', () => {
  describe('state transitions', () => {
    it('starts in CREATED state', () => {
      const machine = new PaymentStateMachine(PaymentStatus.CREATED);
      expect(machine.getCurrentState()).toBe(PaymentStatus.CREATED);
    });

    it('allows PENDING transition from CREATED', () => {
      const machine = new PaymentStateMachine(PaymentStatus.CREATED);
      expect(machine.isValidTransition(PaymentStatus.PENDING)).toBe(true);
      expect(machine.transition(PaymentStatus.PENDING, {
        type: 'CONFIRMED',
        amount: 100,
        currency: 'USD',
        timestamp: new Date()
      })).toBe(true);
      expect(machine.getCurrentState()).toBe(PaymentStatus.PENDING);
    });

    it('allows CONFIRMED transition from PENDING', () => {
      const machine = new PaymentStateMachine(PaymentStatus.PENDING);
      expect(machine.transition(PaymentStatus.CONFIRMED, {
        type: 'CONFIRMED',
        amount: 100,
        currency: 'USD',
        timestamp: new Date()
      })).toBe(true);
      expect(machine.getCurrentState()).toBe(PaymentStatus.CONFIRMED);
    });
  });

  describe('terminal states', () => {
    it('isTerminal returns true for COMPLETED', () => {
      const machine = new PaymentStateMachine(PaymentStatus.COMPLETED);
      expect(machine.isTerminal()).toBe(true);
    });

    it('isTerminal returns true for REFUNDED', () => {
      const machine = new PaymentStateMachine(PaymentStatus.REFUNDED);
      expect(machine.isTerminal()).toBe(true);
    });

    it('isTerminal returns false for PENDING', () => {
      const machine = new PaymentStateMachine(PaymentStatus.PENDING);
      expect(machine.isTerminal()).toBe(false);
    });
  });

  describe('allocation triggering', () => {
    it('does not allow allocation before a completed payment state', () => {
      const machine = new PaymentStateMachine(PaymentStatus.CONFIRMED);
      expect(machine.canTriggerAllocation()).toBe(false);
    });

    it('does not allow allocation for an overpaid state', () => {
      const machine = new PaymentStateMachine(PaymentStatus.OVERPAID);
      expect(machine.canTriggerAllocation()).toBe(false);
    });

    it('allows allocation only after completion', () => {
      const machine = new PaymentStateMachine(PaymentStatus.COMPLETED);
      expect(machine.canTriggerAllocation()).toBe(true);
    });
  });

  describe('invalid transitions', () => {
    it('rejects CONFIRMED from CREATED (skipping PENDING)', () => {
      const machine = new PaymentStateMachine(PaymentStatus.CREATED);
      expect(machine.isValidTransition(PaymentStatus.CONFIRMED)).toBe(false);
    });

    it('rejects CREATED from PENDING (backwards transition)', () => {
      const machine = new PaymentStateMachine(PaymentStatus.PENDING);
      expect(machine.isValidTransition(PaymentStatus.CREATED)).toBe(false);
    });
  });
});
