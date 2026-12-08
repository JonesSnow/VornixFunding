import { NotificationType, type AccountSize as PrismaAccountSize, type Prisma, type ProductCategory as PrismaProductCategory } from '@prisma/client';
import { AccountSizeLabel } from '@/types';
import { queueCustomerEmail } from '@/lib/email/outbox';
import { queueCustomerNotification } from '@/lib/notifications/queue';

export type Mt5VerificationFailure =
  | 'LOGIN_FAILED'
  | 'IDENTITY_MISMATCH'
  | 'BALANCE_MISMATCH'
  | 'OPEN_POSITIONS'
  | 'TRADING_HISTORY_PRESENT'
  | 'CONFIGURATION_MISMATCH'
  | 'NOT_DEMO'
  | 'TERMINAL_IPC_TIMEOUT'
  | 'TERMINAL_DISCONNECTED'
  | 'SYNC_FAILED';

type AlertWriter = Pick<Prisma.TransactionClient, 'user' | 'emailOutbox' | 'notification'>;

const categoryLabels: Record<PrismaProductCategory, string> = {
  BEGINNER: 'Beginner',
  PRO: 'Pro',
  EXPERT: 'Expert',
  DIRECT_FUNDED: 'Direct Funded',
};

const failureMessages: Record<Mt5VerificationFailure, string> = {
  LOGIN_FAILED: 'The local MT5 terminal could not log in to this demo account.',
  IDENTITY_MISMATCH: 'The account identity reported by MT5 did not match the inventory record.',
  BALANCE_MISMATCH: 'The MT5 starting balance did not match the registered account size.',
  OPEN_POSITIONS: 'The MT5 demo inventory account has open positions and cannot be sold as a clean evaluation.',
  TRADING_HISTORY_PRESENT: 'The MT5 demo inventory account has existing trade history and cannot be sold as a clean evaluation.',
  CONFIGURATION_MISMATCH: 'The MT5 currency or leverage did not match the inventory record.',
  NOT_DEMO: 'The connected MT5 account is not an active demo account.',
  TERMINAL_IPC_TIMEOUT: 'The MT5 desktop did not respond to the local verification request.',
  TERMINAL_DISCONNECTED: 'The local MT5 terminal is disconnected.',
  SYNC_FAILED: 'The local MT5 agent could not complete account verification.',
};

export async function queueAdminMt5VerificationAlert(
  tx: AlertWriter,
  input: {
    eventKey: string;
    login: string;
    size: PrismaAccountSize;
    category: PrismaProductCategory;
    failure: Mt5VerificationFailure;
    assigned?: boolean;
  },
): Promise<string[]> {
  const administrators = await tx.user.findMany({
    where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, emailVerified: { not: null } },
    select: { id: true, email: true, name: true },
  });

  const summary = input.assigned
    ? `Monitoring needs attention for assigned MT5 account ${input.login}. The evaluation remains in progress and the local agent will retry.`
    : `MT5 account ${input.login} could not be verified and is unavailable for assignment.`;
  const emailIds: string[] = [];
  for (const administrator of administrators) {
    const key = administrator.email.trim().toLowerCase();
    emailIds.push(await queueCustomerEmail(tx, {
      to: administrator.email,
      name: administrator.name,
      eventKey: `${input.eventKey}:${key}`,
      subject: 'VORNIX MT5 account needs attention',
      title: 'MT5 account needs attention',
      paragraphs: [
        summary,
        `Inventory offer: ${AccountSizeLabel[input.size]} · ${categoryLabels[input.category]}.`,
        `Issue: ${failureMessages[input.failure]}`,
        input.assigned
          ? 'Open Admin → Accounts and the monitor logs to check the login, server and terminal connection. The assigned account stays in the retry queue.'
          : 'Open Admin → Accounts to correct the login, server or balance, then request verification before selling the account.',
      ],
    }));
    await queueCustomerNotification(tx, {
      userId: administrator.id,
      eventKey: `${input.eventKey}:notification:${key}`,
      type: NotificationType.SYSTEM_ANNOUNCEMENT,
      title: 'MT5 account needs attention',
      content: summary,
    });
  }
  return emailIds;
}
