import { NotificationType, type Prisma } from '@prisma/client';

type NotificationWriter = Pick<Prisma.TransactionClient, 'notification'>;

export type CustomerNotification = {
  userId: string;
  eventKey: string;
  type: NotificationType;
  title: string;
  content: string;
};

/** Queue an in-app update within the transaction that changes the related record. */
export async function queueCustomerNotification(writer: NotificationWriter, input: CustomerNotification): Promise<void> {
  await writer.notification.upsert({
    where: { eventKey: input.eventKey },
    create: input,
    update: {},
  });
}
