/**
 * Client-safe question content for the Leaders Brands intake (6 questions).
 * Scoring and routing live in lib/scoring.ts + lib/routing.ts (server only).
 * Option ids are the letters from the intake spec (a, b, c...).
 */
export type Option = { id: string; label: string };
export type ChoiceQuestion = {
  id: string;
  prompt: string;
  options: Option[];
  /** Optional free-text follow-up shown after an option is picked (their own words). */
  detail?: { prompt: string; placeholder: string };
};

export const SERVICES = {
  book: "Book Publishing Package",
  content: "Authority Content Program",
  speaking: "Speaking and Media Visibility",
  conversion: "Conversion Engine (Book-to-Business Sprint)",
  full: "365-Day Leaders Branding Program",
  tbd: "To be mapped on the call",
} as const;
export type ServiceId = keyof typeof SERVICES;

/** PLACEHOLDER investment bands for Q6. Replace with the real Leaders Brands ranges. */
export const PRICE_BANDS = {
  low: "Under $5,000",
  mid: "$5,000 to $15,000",
  high: "$15,000 or more",
};

export const CHOICE_QUESTIONS: ChoiceQuestion[] = [
  {
    id: "q1",
    prompt: "Where are you with your book right now?",
    options: [
      { id: "a", label: "Just an idea, or no book yet" },
      { id: "b", label: "Writing it, or I have a draft" },
      { id: "c", label: "Finished manuscript, not published" },
      { id: "d", label: "Already published" },
    ],
  },
  {
    id: "q2",
    prompt: "What's the one result you want most in the next 12 months?",
    options: [
      { id: "a", label: "Credibility. Being seen as the go-to expert" },
      { id: "b", label: "Being visible online with consistent content" },
      { id: "c", label: "Speaking stages, podcasts, media" },
      { id: "d", label: "More high-value clients and revenue" },
      { id: "e", label: "All of the above. A full brand" },
      { id: "f", label: "Not sure yet" },
    ],
    detail: { prompt: "In your own words, what would that look like?", placeholder: "e.g. 10 new consulting clients, a TEDx stage, 50k followers" },
  },
  {
    id: "q3",
    prompt: "How do you get clients today, and roughly what is one new client worth to you?",
    options: [
      { id: "a", label: "No clear business behind this yet" },
      { id: "b", label: "Referrals or word of mouth. Client value under $5,000" },
      { id: "c", label: "Established business. Client value $5,000 or more" },
    ],
  },
  {
    id: "q4",
    prompt: "When do you want this in motion?",
    options: [
      { id: "a", label: "In the next 30 days" },
      { id: "b", label: "Within 90 days" },
      { id: "c", label: "Sometime this year" },
      { id: "d", label: "Just exploring" },
    ],
  },
  {
    id: "q5",
    prompt: "Besides you, who else is part of this decision?",
    options: [
      { id: "a", label: "Just me" },
      { id: "b", label: "A partner or spouse, and they can join the call" },
      { id: "c", label: "A partner, spouse, or board who can't join" },
      { id: "d", label: "Not sure yet" },
    ],
  },
  {
    id: "q6",
    prompt: "Building a brand like this is an investment. Which range fits what you have in mind?",
    options: [
      { id: "a", label: `Under ${PRICE_BANDS.low.replace("Under ", "")}` },
      { id: "b", label: PRICE_BANDS.mid },
      { id: "c", label: PRICE_BANDS.high },
      { id: "d", label: "I need to understand the options first" },
    ],
  },
];

export const END_MESSAGES = {
  alinka: (service: string) =>
    `Based on what you shared, the best next step is a strategy call with Alinka, our co-founder. She'll map out exactly how ${service} would work for you.`,
  setter: "Based on what you shared, the best next step is a short call with our team to map out your goals, so we point you to the right path.",
  /** Shown when a ready prospect's chosen time is only open on the round robin calendar. `when` is already formatted. */
  offer: (setter: string | null, when: string) =>
    `Okay. Just a moment ago you were automatically scheduled with ${setter ?? "one of our publishing consultants"} on ${when}, but based on what you shared, it looks like this is a good fit to talk to our co-founder directly. You can keep your time with our publishing consultant and get sent to Alinka eventually, or you can book your time with Alinka here.`,
  nurture: "Thanks for sharing all this. I'll send you a few resources that fit where you are right now, and we can reconnect when the timing is right.",
};
