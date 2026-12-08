import Image from 'next/image';

export function BackgroundCanvas() {
  return <figure className="market-stage" aria-label="Three independently moving three-dimensional trading candles in a dark architectural setting">
    <Image src="/images/vornix-market-plate.png" alt="" fill priority quality={90} sizes="100vw" className="market-stage-image market-plate" />
    <Image src="/images/vornix-market-hero.png" alt="" fill quality={90} sizes="100vw" className="market-stage-image market-mobile-image" />
    {['small', 'middle', 'tall'].map((name) => <span key={name} className={`market-candle market-candle-${name}`} aria-hidden="true">
      <Image src="/images/vornix-market-candles.png" alt="" fill quality={92} sizes="100vw" className="market-stage-image" />
    </span>)}
  </figure>;
}
