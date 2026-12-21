import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'FAQs: Programmes, Fees and Rules',
  description: 'Answers about VORNIX Funding account sizes, fees, trading rules, registration, account delivery, payments and evaluation progress.',
  alternates: { canonical: '/faq' },
};

export { default } from '@/app/public/faq/page';
