// Small 14px line icons for chips and buttons. Decorative: always paired with text.
const base = {
  width: 14,
  height: 14,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

export const TicketIcon = () => (
  <svg {...base}>
    <path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v8a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2Z" />
    <path d="M13 6v2M13 11v2M13 16v2" />
  </svg>
);

export const SeatIcon = () => (
  <svg {...base}>
    <path d="M6 11V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5" />
    <path d="M4 11h16v5H4zM6 16v4M18 16v4" />
  </svg>
);

export const SparkIcon = () => (
  <svg {...base}>
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />
  </svg>
);

export const PopcornIcon = () => (
  <svg {...base}>
    <path d="M5 9h14l-2 12H7Z" />
    <path d="M7 9a2.5 2.5 0 0 1 3-3.5 2.5 2.5 0 0 1 4 0A2.5 2.5 0 0 1 17 9M10 9l.5 12M14 9l-.5 12" />
  </svg>
);

export const QrIcon = () => (
  <svg {...base}>
    <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2" />
  </svg>
);

export const PulseIcon = () => (
  <svg {...base}>
    <path d="M3 12h4l2-5 4 10 2-5h6" />
  </svg>
);
