/**
 * Client-safe question content (NEPQ-style guided flow).
 * Scoring lives in lib/scoring.ts (server only) so prospects can't see how answers are weighted.
 *
 * NEPQ stages used: Situation -> Problem awareness -> Solution awareness -> Consequence -> Commitment.
 * `echo` is a short reflective line shown above the NEXT question (active listening).
 */
export type Option = { id: string; label: string; echo: string };
export type ChoiceQuestion = { id: string; stage: string; prompt: string; hint?: string; options: Option[] };

export const SERVICES = {
  book: {
    name: "The Signature Book Program",
    blurb: "A ghostwritten book, from founder interviews to a published title.",
  },
  brand: {
    name: "The Authority Brand Program",
    blurb: "Positioning, personal brand and ongoing thought-leadership writing.",
  },
  discovery: {
    name: "A Discovery Call",
    blurb: "We'll map the right path together on the call.",
  },
} as const;
export type ServiceId = keyof typeof SERVICES;

export const CHOICE_QUESTIONS: ChoiceQuestion[] = [
  {
    id: "goal",
    stage: "Where you are",
    prompt: "{first}, what made you start looking into this?",
    hint: "Pick the one that feels closest.",
    options: [
      { id: "book", label: "I want to write and publish a book", echo: "A book is the one asset that keeps opening doors long after it's written." },
      { id: "ghost", label: "I'd love someone to write it for me (ghostwriting)", echo: "Getting your voice onto the page without losing months of your calendar. That's a smart instinct." },
      { id: "brand", label: "I want to build or sharpen my personal or company brand", echo: "Brand is what people say about you when you're not in the room." },
      { id: "writing", label: "I want my ideas out there: articles, posts, speeches", echo: "Ideas only compound once they're out in the world." },
    ],
  },
  {
    id: "stage",
    stage: "Where you are",
    prompt: "And where does that stand today?",
    options: [
      { id: "idea", label: "It's still just an idea in my head", echo: "Everything worth building starts exactly there." },
      { id: "draft", label: "I've got notes, a draft, or some content", echo: "So you're not starting from zero. That helps." },
      { id: "stalled", label: "I started, then it stalled", echo: "That's more common than you'd think, and usually it isn't about talent." },
      { id: "unhappy", label: "I'm working with someone, but it isn't clicking", echo: "That's frustrating, especially when you've already put time into it." },
    ],
  },
  {
    id: "obstacle",
    stage: "What's in the way",
    prompt: "What's been the biggest thing standing between you and getting it done?",
    options: [
      { id: "time", label: "Honestly, I don't have the time", echo: "Time is usually the real cost, not money." },
      { id: "how", label: "I'm not sure how to structure or position it", echo: "Clarity first, then execution. That order matters." },
      { id: "partner", label: "I haven't found the right partner", echo: "The wrong fit costs more than waiting for the right one." },
      { id: "priority", label: "It was never urgent enough, until now", echo: "Something shifted. That's worth paying attention to." },
    ],
  },
  {
    id: "tried",
    stage: "What you've tried",
    prompt: "What have you tried so far to solve it, and how did that go?",
    options: [
      { id: "nothing", label: "Nothing yet. This is my first real look", echo: "Good. You get to start with the right approach." },
      { id: "diy", label: "I've tried doing it myself", echo: "Doing it yourself shows commitment, and it also shows where the limits are." },
      { id: "freelance", label: "I've hired freelancers, with mixed results", echo: "Inconsistent results from piecemeal help is the usual story." },
      { id: "pro", label: "I've worked with an agency or ghostwriter", echo: "Then you already know what good looks like, and what it isn't." },
    ],
  },
  {
    id: "cost",
    stage: "What it's costing you",
    prompt: "If nothing changes over the next 12 months, what does that cost you?",
    hint: "Be honest. It's just between us.",
    options: [
      { id: "revenue", label: "Clients and revenue I should be winning", echo: "That's a real number, even if it never shows up on an invoice." },
      { id: "credibility", label: "Credibility and visibility in my industry", echo: "Visibility compounds both ways, up and down." },
      { id: "story", label: "Another year of my story staying untold", echo: "That one tends to weigh on people more than they admit." },
      { id: "little", label: "Honestly, not much", echo: "Fair enough. It's good to know where you stand." },
    ],
  },
  {
    id: "timeline",
    stage: "Moving forward",
    prompt: "If we found the right fit, when would you want this to be moving?",
    options: [
      { id: "now", label: "Right away, within the next 30 days", echo: "Then let's not waste your time." },
      { id: "soon", label: "In the next 1 to 3 months", echo: "Good, enough runway to do it properly." },
      { id: "year", label: "Sometime this year", echo: "Understood. Let's make sure the plan is solid." },
      { id: "explore", label: "I'm just exploring for now", echo: "Totally fine. Exploring is a smart first step." },
    ],
  },
  {
    id: "decision",
    stage: "Moving forward",
    prompt: "Think about the last time you invested in growing yourself or your business. How did you decide?",
    options: [
      { id: "fast", label: "I knew what I wanted and moved quickly", echo: "" },
      { id: "team", label: "I talked it through with a partner or team first", echo: "" },
      { id: "shop", label: "I compared lots of options over several weeks", echo: "" },
      { id: "lean", label: "I kept costs low and did part of it myself", echo: "" },
    ],
  },
];

export const VISION_PROMPT = "Last one. Picture it a year from now and it went perfectly. What does that look like for you?";
export const VISION_MAX = 500;
