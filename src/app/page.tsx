import { Countdown } from "@/components/countdown";
import { Eyebrow } from "@/components/eyebrow";
import { Chip, ScrollFloat } from "@/components/float-chip";
import { Hero } from "@/components/hero";
import { PopcornIcon, PulseIcon, QrIcon, SparkIcon } from "@/components/icons";
import { PartnerStrip } from "@/components/partner-strip";
import { PosterCard } from "@/components/poster-card";
import { Reveal } from "@/components/reveal";
import { TicketSelector } from "@/components/tickets/ticket-selector";
import { EVENT } from "@/lib/shared/event";

const FAQ = [
  {
    q: "How does the Dune & Doom double ticket work?",
    a: "It's one pass with one QR code that covers a seat at both films. It's scanned once at the Dune entrance and once at the Doom entrance.",
  },
  {
    q: "When do I get my tickets?",
    a: "As soon as your payment is confirmed by the payment provider — usually within seconds. You'll see your QR codes on screen and get them by email. If you don't see the email, check spam or open the link on your order page.",
  },
  {
    q: "What if my payment fails or I close the page?",
    a: "Nothing is charged twice. Your seats are held for a few minutes while you pay; if you don't complete payment, they're released for someone else and you can start again.",
  },
  {
    q: "Does everyone in my group need a ticket?",
    a: "Yes — every guest needs their own QR code. You can buy up to 4 tickets per order and mix ticket types.",
  },
  {
    q: "What's included?",
    a: "A large popcorn and drink with every ticket, plus entry to the opening-day after party. These are the discounted opening-day prices.",
  },
  {
    q: "Refunds",
    a: "Tickets are non-refundable except where we can't issue them. In the rare case a payment arrives after your seat hold ended and the film has sold out, we refund you in full automatically.",
  },
];

export default function Home() {
  return (
    // `isolate` gives the fixed poster backdrop (z -10) a layer above the body background.
    <main className="relative isolate">
      <Hero />

      <section className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 py-24 sm:px-8 lg:grid-cols-2 lg:py-32">
        <ScrollFloat from="left" className="left-2 top-16 sm:left-6 lg:left-0 lg:top-28">
          <Chip icon={<QrIcon />}>One QR · both films</Chip>
        </ScrollFloat>
        <ScrollFloat from="right" floatDelay={-5} className="right-2 top-[44%] sm:right-6 lg:right-auto lg:left-0 lg:top-auto lg:bottom-24">
          <Chip icon={<SparkIcon />}>After party included</Chip>
        </ScrollFloat>
        <PosterCard />
        <Reveal>
          <Eyebrow>OPENING DAY · {EVENT.posterDate}</Eyebrow>
          <h2 className="mt-4 font-display text-4xl font-semibold leading-tight text-cream sm:text-5xl">
            Two worlds.
            <br />
            One night in <span className="font-extralight text-sun">Port Harcourt.</span>
          </h2>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-cream/75">
            Dune and Doom land on the same day, so we&apos;re showing both, back to back, at {EVENT.venue}. Grab the double
            feature or pick your side, then stay for the after party.
          </p>
          <div className="mt-10">
            <Countdown />
          </div>
        </Reveal>
      </section>

      <section id="tickets" className="relative scroll-mt-6 px-5 pb-36 pt-10 sm:px-8">
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[60%] bg-[radial-gradient(ellipse_at_top,rgba(194,97,31,0.35),transparent_65%)]" />
        <ScrollFloat from="left" className="left-[6%] top-24 hidden lg:block">
          <Chip icon={<PulseIcon />}>Seat counts update live</Chip>
        </ScrollFloat>
        <ScrollFloat from="right" floatDelay={-7} className="right-[6%] top-40 hidden lg:block">
          <Chip icon={<PopcornIcon />}>Large popcorn &amp; drink</Chip>
        </ScrollFloat>
        <div className="mx-auto max-w-6xl">
          <Reveal className="text-center">
            <Eyebrow>TICKETS</Eyebrow>
            <h2 className="mt-4 font-display text-4xl font-semibold text-cream sm:text-5xl">
              Choose your <span className="font-extralight text-sun">side</span>
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-cream/70">
              206 seats per film. Seat counts update live, and checkout guarantees your seat the moment it&apos;s held.
            </p>
          </Reveal>
          <div className="mt-14">
            <TicketSelector />
          </div>
        </div>
      </section>

      <section className="border-t border-cream/10 bg-umber/30 px-5 py-24 sm:px-8">
        <div className="mx-auto grid max-w-6xl gap-16 lg:grid-cols-[1fr_1.3fr]">
          <Reveal>
            <Eyebrow>VENUE</Eyebrow>
            <h2 className="mt-4 font-display text-3xl font-semibold text-cream">{EVENT.venue}</h2>
            <address className="mt-4 text-lg not-italic leading-relaxed text-cream/75">
              {EVENT.address[0]}
              <br />
              {EVENT.address[1]}
            </address>
            <p className="mt-2 text-cream/75">{EVENT.dateLabel}</p>
            <a
              href={EVENT.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-8 inline-flex items-center gap-2 rounded-full border border-cream/25 px-6 py-3 font-display text-sm font-semibold text-cream transition hover:border-sun hover:text-sun"
            >
              Open in Maps ↗
            </a>
          </Reveal>
          <Reveal>
            <Eyebrow>QUESTIONS</Eyebrow>
            <div className="mt-4 divide-y divide-cream/10 border-y border-cream/10">
              {FAQ.map((item) => (
                <details key={item.q} className="group py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 font-display text-base font-medium text-cream">
                    {item.q}
                    <span className="text-xl text-sun transition-transform duration-300 group-open:rotate-45" aria-hidden>
                      +
                    </span>
                  </summary>
                  <p className="mt-3 leading-relaxed text-cream/70">{item.a}</p>
                </details>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      <footer className="px-5 pb-16 pt-20 sm:px-8">
        <p className="mb-8 text-center font-display text-xs font-semibold tracking-[0.35em] text-cream/50">IN PARTNERSHIP WITH</p>
        <PartnerStrip variant="section" />
        <p className="mt-16 text-center text-xs text-cream/40">
          DUNESDAY · {EVENT.dateLabel} · {EVENT.venue}, {EVENT.address.join(", ")}
        </p>
      </footer>
    </main>
  );
}
