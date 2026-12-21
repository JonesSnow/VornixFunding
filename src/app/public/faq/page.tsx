import type { Metadata } from 'next';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Container } from '@/components/layout/Container';
import { PublicShell } from '@/components/layout/PublicShell';
import { PageHeader } from '@/components/design/editorial';

export const metadata: Metadata = {
  title: 'FAQs: Programmes, Fees and Rules',
  description: 'Answers about VORNIX Funding account sizes, fees, trading rules, registration, account delivery, payments and evaluation progress.',
  alternates: { canonical: '/faq' },
};

const questions = [
  { question: 'How do I purchase a programme?', answer: 'Create and verify your profile, select a published programme and account size, then choose Buy this account. Checkout lists only supported payment tokens and networks, then shows the exact amount and receiving address for your choice. After confirmation, a matching trading account is assigned or prepared for your order.' },
  { question: 'Which payment methods can I use?', answer: 'Checkout shows the USDC and USDT token/network combinations available for your order, including Binance-Peg USDT (BSC-USD) on BNB Smart Chain when available. Use the exact token, network, amount and address shown before the payment window ends. A public sending-wallet address is optional; a transfer that cannot be uniquely matched may need manual review. VORNIX adds no payment provider fee, but your wallet charges network gas separately.' },
  { question: 'When is my trading account assigned?', answer: 'After your payment is confirmed, we assign a matching account or prepare one for you. We email your login details when it is ready. You can follow the status in your dashboard.' },
  { question: 'Are the trading accounts live?', answer: 'No. VORNIX currently uses simulated trading accounts on MetaTrader 5. The displayed account balances are not live capital.' },
  { question: 'How are trading rules selected?', answer: 'Each programme has published targets and risk limits. Review its full rules before purchasing. Your dashboard shows your progress and any rule findings.' },
  { question: 'How do I receive account details?', answer: 'We email your broker, server, login and trading password after assignment. Keep this email private and contact Support if it does not arrive.' },
  { question: 'Can VORNIX transfer payouts?', answer: 'No. Reward shares and payout schedules are stated in the rulebook, but payout calculations, approvals and transfers are not yet available in the app.' },
  { question: 'When does monitoring begin?', answer: 'Your evaluation starts when your assigned account is activated. Your dashboard shows the latest trading update. A delayed update does not count as a rule breach.' },
];

export default function FaqPublicPage() {
  return (
    <PublicShell>
      <Container className="py-20 sm:py-28">
        <PageHeader
          eyebrow="Questions"
          title="What is available now."
          intro="A clear guide to programmes, payments, account delivery and monitoring."
          rule={false}
        />

        <Accordion type="single" collapsible className="mt-12 max-w-3xl">
          {questions.map((item, index) => (
            <AccordionItem key={item.question} value={`question-${index}`} className="border-b border-vornix-border">
              <AccordionTrigger className="group flex items-center justify-between py-6 text-left text-[15px] font-semibold text-vornix-foreground hover:text-vornix-accent transition-colors">
                {item.question}
              </AccordionTrigger>
              <AccordionContent className="pb-4 text-sm leading-7 text-vornix-text-secondary">{item.answer}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Container>
    </PublicShell>
  );
}
