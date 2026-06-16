import { useState, useRef, useEffect, useCallback } from 'react';
import posthog from 'posthog-js';

type View = 'inbox' | 'chat';

interface ExperienceCard {
  id: string;
  title: string;
  image: string;
  rating: number;
  reviewCount: number;
  price: number;
  duration: string;
  host: string;
  url: string;
  expDescription?: string;
  reviews?: { text: string; author: string }[];
  description?: string;
  highlight?: string;
  reason?: string;
  quotes?: { text: string; author: string }[];
}

interface Message {
  id: string;
  role: 'user' | 'agent';
  text: string;
  question?: string;
  cards?: ExperienceCard[];
  timestamp: string;
  editStep?: ConversationStep;
  editChips?: QuickReply[];
  editLabel?: string;
}

interface QuickReply {
  label: string;
  value: string;
}

interface AgentResponse {
  text: string;
  question?: string;
  chips?: QuickReply[];
  cards?: ExperienceCard[];
  showMore?: boolean;
  freetextQuery?: string;
}

const DESTINATION = 'Paris';

const INBOX_MESSAGES = [
  { id: 'i1', from: 'airbnb', text: "Your reservation is confirmed! You're all set for Paris, Jun 14–19. Check-in details will be sent 48 hours before arrival.", time: 'Mon 9:41 AM' },
  { id: 'i2', from: 'user',   text: "Thanks! Really looking forward to it.", time: 'Mon 9:44 AM' },
  { id: 'i3', from: 'airbnb', text: "Great! Let us know if you need anything before your trip.", time: 'Mon 9:45 AM' },
];

function now() {
  return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

async function fetchExperiences(profile: UserProfile, excludeIds: string[] = [], freetext?: string): Promise<ExperienceCard[]> {
  const res = await fetch('/api/experiences', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      location: DESTINATION,
      checkIn: BOOKING.checkIn,
      checkOut: BOOKING.checkOut,
      guests: BOOKING.adults + BOOKING.kids,
      energy: profile.energy,
      activities: profile.activities,
      constraints: profile.constraints,
      occasion: profile.occasion,
      budget: profile.budget,
      familiarity: profile.familiarity,
      excludeIds,
      freetext,
    }),
  });
  const data = await res.json() as { experiences: ExperienceCard[] };
  return data.experiences;
}

async function generateInsight(card: ExperienceCard, profile: UserProfile): Promise<Partial<ExperienceCard>> {
  try {
    const res = await fetch('/api/insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ card, profile }),
    });
    return await res.json() as Partial<ExperienceCard>;
  } catch {
    return {};
  }
}

const BOOKING = {
  destination: DESTINATION,
  nights: 5,
  adults: 2,
  kids: 1,
  checkIn: 'Jun 14',
  checkOut: 'Jun 19',
};

type ConversationStep =
  | 'q1_familiarity'
  | 'q2_occasion'
  | 'q3_energy'
  | 'q4_activities'
  | 'q5_constraints'
  | 'q6_budget'
  | 'results'
  | 'refine_freetext';

interface UserProfile {
  step: ConversationStep;
  familiarity: string | null;
  occasion: string | null;
  energy: string | null;
  activities: string[];
  constraints: string[];
  budget: string | null;
  refining: boolean;
}

const INITIAL_PROFILE: UserProfile = {
  step: 'q1_familiarity',
  familiarity: null,
  occasion: null,
  energy: null,
  activities: [],
  constraints: [],
  budget: null,
  refining: false,
};

const Q1_CHIPS: QuickReply[] = [
  { label: "First time — I've never been",             value: 'first-time'   },
  { label: 'Returning — this will be my second visit', value: 'second-visit' },
  { label: "I've been numerous times",                 value: 'frequent'     },
];

const Q2_CHIPS: QuickReply[] = [
  { label: 'No occasion — just exploring',      value: 'none'        },
  { label: 'Anniversary or romantic milestone', value: 'anniversary' },
  { label: 'Birthday',                          value: 'birthday'    },
  { label: 'Honeymoon',                         value: 'honeymoon'   },
  { label: 'Bachelor or bachelorette',          value: 'bach'        },
  { label: 'Family reunion',                    value: 'reunion'     },
];

const Q3_CHIPS: QuickReply[] = [
  { label: 'Slow and relaxed',       value: 'cultural' },
  { label: 'Active and on the go',   value: 'active'   },
  { label: 'Indulgent and sensory',  value: 'food'     },
  { label: 'Social and spontaneous', value: 'social'   },
  { label: 'Curious and offbeat',    value: 'offbeat'  },
];

interface EnergyCard { value: string; heading: string; subheading: string; }

const Q1_FAMILIARITY_CARDS: EnergyCard[] = [
  { value: 'first-time',   heading: "First time",           subheading: `I've never been to ${DESTINATION}`              },
  { value: 'second-visit', heading: 'Returning',            subheading: `This will be my second visit to ${DESTINATION}` },
  { value: 'frequent',     heading: "I've been many times", subheading: `I know ${DESTINATION} well`                     },
];

const Q3_ENERGY_CARDS: EnergyCard[] = [
  { value: 'cultural', heading: 'Slow and relaxed',       subheading: 'Easy pace, lingering, taking it all in'     },
  { value: 'active',   heading: 'Active and on the go',   subheading: 'Moving, energetic, making the most of it'   },
  { value: 'food',     heading: 'Indulgent and sensory',  subheading: 'Rich experiences, pleasure, atmosphere'     },
  { value: 'social',   heading: 'Social and spontaneous', subheading: 'Going with the flow, open to anything'      },
  { value: 'offbeat',  heading: 'Curious and offbeat',    subheading: 'Unexpected, surprising, off the usual path' },
];

const Q4_CHIPS: QuickReply[] = [
  { label: 'Eating and drinking at great local spots',          value: 'food'      },
  { label: 'Exploring nature and the outdoors',                 value: 'nature'    },
  { label: 'Learning about history and culture',                value: 'history'   },
  { label: 'Creating something (cooking, art, crafts)',         value: 'creating'  },
  { label: 'Meeting and connecting with locals',                value: 'locals'    },
  { label: 'Getting active (cycling, sport, water activities)', value: 'active'    },
  { label: 'Wellness and slowing down',                         value: 'wellness'  },
  { label: 'Nightlife, concerts and live entertainment',        value: 'nightlife' },
];

function ActivityIcon({ value, selected }: { value: string; selected: boolean }) {
  const color = selected ? '#E61E4D' : '#222';
  const icons: Record<string, JSX.Element> = {
    food: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/>
      </svg>
    ),
    nature: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 8C8 10 5.9 16.17 3.82 22"/><path d="M9.5 9.5C8 13 9 17 11.24 19.5"/><path d="M21 3a15.36 15.36 0 0 0-6 14"/><path d="M3 3c0 0 3 1 7 8"/>
      </svg>
    ),
    history: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/>
      </svg>
    ),
    creating: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/>
      </svg>
    ),
    locals: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
      </svg>
    ),
    active: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="18.5" cy="5" r="1.5"/><polyline points="5 12 10 12 13 7 17 17 19 13 22 13"/><path d="M3 17l3-3 2.5 2.5L12 13"/>
      </svg>
    ),
    wellness: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
      </svg>
    ),
    nightlife: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>
      </svg>
    ),
  };
  return icons[value] ?? null;
}

const Q5_CHIPS: QuickReply[] = [
  { label: 'We have young kids in the group',  value: 'kids'      },
  { label: 'Someone has mobility limitations', value: 'mobility'  },
  { label: "We'd rather avoid tourist crowds", value: 'no-crowds' },
  { label: 'We have dietary restrictions',     value: 'dietary'   },
];

const Q6_CHIPS: QuickReply[] = [
  { label: 'Budget-friendly (under $50/person)',         value: 'budget'  },
  { label: 'Mid-range ($50–150/person)',                 value: 'mid'     },
  { label: 'Open to splurging ($150+/person)',           value: 'luxury'  },
  { label: 'No preference — just show me the best fit', value: 'no-pref' },
];

function buildRecsIntro(profile: UserProfile): string {
  const energyLabel: Record<string, string> = {
    cultural: 'a laid-back, cultural trip',
    active:   'an active, outdoorsy adventure',
    food:     'a food and drink-focused trip',
    social:   'a social, spontaneous trip',
    offbeat:  'something weird and wonderful',
  };
  const occasionNote: Record<string, string> = {
    anniversary: ' — perfect for a romantic milestone',
    birthday:    ' — great for a birthday celebration',
    honeymoon:   ' — ideal for a honeymoon',
    bach:        ' — perfect for a bach party',
    reunion:     ' — great for a family reunion',
  };
  const energy = profile.energy ? (energyLabel[profile.energy] ?? 'your trip') : 'your trip';
  const occasion = profile.occasion && profile.occasion !== 'none' ? (occasionNote[profile.occasion] ?? '') : '';
  const topActivities = profile.activities.length ? ` with a focus on ${profile.activities.slice(0, 2).join(' and ')}` : '';
  return `Here's what I found — curated for ${energy}${topActivities}${occasion}. Tap any card to see the full listing:`;
}

const Q1_KNOWN = new Set(['first-time', 'second-visit', 'frequent']);
const Q2_KNOWN = new Set(['none', 'anniversary', 'birthday', 'honeymoon', 'bach', 'reunion']);
const Q3_KNOWN = new Set(['cultural', 'active', 'food', 'social', 'offbeat']);

function getAgentResponse(
  text: string,
  profile: UserProfile,
): { response: AgentResponse; profileUpdates: Partial<UserProfile> } {
  switch (profile.step) {
    case 'q1_familiarity': {
      const familiarity = text;
      posthog.capture('concierge_familiarity_selected', { familiarity });
      const isFreetext = !Q1_KNOWN.has(familiarity);
      const ack = isFreetext
        ? `That's really helpful context — thank you. Understanding where you're coming from makes a big difference in what I suggest. I'll make sure the picks reflect that.`
        : familiarity === 'first-time'
          ? `First time in ${DESTINATION} — how exciting! I'll make sure the suggestions give you an essential pulse of the city: the iconic sights, the must-do experiences, and the moments that make ${DESTINATION} feel like ${DESTINATION}. Nothing you'll wish you hadn't missed.`
          : familiarity === 'second-visit'
            ? `Good to know — you've already got the first-timer foundations, so I'll work to get you a little deeper under the surface. Expect suggestions that go beyond the obvious and start revealing the ${DESTINATION} that locals actually love.`
            : `A ${DESTINATION} regular — I love it. For someone who knows the city well, I won't waste your time with the obvious. Based on exactly what you tell me about your tastes and interests, I'll find the kinds of experiences that still have the power to surprise — the hidden layers, the niche obsessions, the things most visitors never find, matched to you specifically.`;
      return {
        response: { text: ack, question: 'Is this trip celebrating anything special?', chips: Q2_CHIPS },
        profileUpdates: { step: 'q2_occasion', familiarity },
      };
    }

    case 'q2_occasion': {
      const occasion = text;
      posthog.capture('concierge_occasion_selected', { occasion });
      const isFreetext = !Q2_KNOWN.has(occasion);
      const ack = isFreetext
        ? `Oh that's a lovely reason to be there — I'll absolutely keep that in mind. The right experience can make a trip feel really special.`
        : ({
            none:        `Got it — pure exploration. That gives us a lot to work with.`,
            anniversary: `How lovely — I'll make sure the experiences I suggest feel special and a little romantic.`,
            birthday:    `A birthday in ${DESTINATION} — we can absolutely make that feel memorable. I'll keep it in mind.`,
            honeymoon:   `Congratulations! I'll lean into the more magical, intimate side of what ${DESTINATION} has to offer.`,
            bach:        `Brilliant — I'll make sure the picks are fun and a little unforgettable.`,
            reunion:     `A family reunion in ${DESTINATION} — that's special. I'll find things the whole group can enjoy together.`,
          }[occasion] ?? 'Got it.');
      return {
        response: { text: ack, question: 'What kind of energy are you looking for on this trip?', chips: Q3_CHIPS },
        profileUpdates: { step: 'q3_energy', occasion },
      };
    }

    case 'q3_energy': {
      const energy = text;
      posthog.capture('concierge_energy_selected', { energy });
      const isFreetext = !Q3_KNOWN.has(energy);
      if (profile.refining) {
        return {
          response: { text: buildRecsIntro({ ...profile, energy }), chips: [{ label: 'See more options', value: 'show-more' }, { label: '✏️ Adjust my picks', value: 'refine' }] },
          profileUpdates: { step: 'results', energy, refining: false },
        };
      }
      const ack = isFreetext
        ? `I love that — you clearly know the kind of trip you want, and that makes my job so much easier. I'll find things that match that feeling.`
        : `Perfect — that really helps me narrow things down.`;
      return {
        response: { text: ack, question: 'What do you most enjoy doing when you travel? Pick up to 3.', chips: Q4_CHIPS },
        profileUpdates: { step: 'q4_activities', energy },
      };
    }

    case 'q4_activities': {
      const isChipSelection = text.startsWith('activities:');
      const activities = isChipSelection
        ? text.replace('activities:', '').split(',').map(s => s.trim()).filter(Boolean)
        : [text];
      posthog.capture('concierge_activities_selected', { activities });
      if (profile.refining) {
        return {
          response: { text: buildRecsIntro({ ...profile, activities }), chips: [{ label: 'See more options', value: 'show-more' }, { label: '✏️ Adjust my picks', value: 'refine' }] },
          profileUpdates: { step: 'results', activities, refining: false },
        };
      }
      const ack = isChipSelection
        ? `Great choices — I'm building a clearer picture of what you're looking for.`
        : `That's exactly the kind of thing I need to know — it really helps me find the right fit. I've made a note of that.`;
      return {
        response: { text: ack, question: 'Any special considerations to keep in mind?', chips: Q5_CHIPS },
        profileUpdates: { step: 'q5_constraints', activities },
      };
    }

    case 'q5_constraints': {
      const isChipSelection = text.startsWith('constraints:');
      const constraints = isChipSelection
        ? text.replace('constraints:', '').split(',').map(s => s.trim()).filter(Boolean)
        : [text];
      posthog.capture('concierge_constraints_selected', { constraints });
      const ack = isChipSelection
        ? `Noted — I'll make sure to factor that in.`
        : `Absolutely, that's really useful to know. I want every suggestion to be a genuine fit — not just a good experience in general, but the right one for you specifically.`;
      return {
        response: { text: ack, question: 'Almost there — how do you feel about price?', chips: Q6_CHIPS },
        profileUpdates: { step: 'q6_budget', constraints },
      };
    }

    case 'q6_budget': {
      const budget = text;
      posthog.capture('concierge_budget_selected', { budget });
      return {
        response: { text: buildRecsIntro({ ...profile, budget }), chips: [{ label: 'See more options', value: 'show-more' }, { label: '✏️ Adjust my picks', value: 'refine' }] },
        profileUpdates: { step: 'results', budget, refining: false },
      };
    }

    case 'results': {
      const l = text.toLowerCase();
      if (l.includes('refine') || l.includes('adjust')) {
        return {
          response: { text: "Sure — what would you like to change?", chips: [{ label: 'Different activities', value: 'refine:activities' }, { label: 'Adjust budget', value: 'refine:budget' }, { label: 'Change the vibe', value: 'refine:energy' }, { label: 'Tell me what you want', value: 'refine:freetext' }] },
          profileUpdates: {},
        };
      }
      if (l.startsWith('refine:activities')) return { response: { text: "What would you love to do? Pick up to 3.", chips: Q4_CHIPS }, profileUpdates: { step: 'q4_activities', refining: true } };
      if (l.startsWith('refine:budget')) return { response: { text: "How do you feel about price?", chips: Q6_CHIPS }, profileUpdates: { step: 'q6_budget', refining: true } };
      if (l.startsWith('refine:energy')) return { response: { text: "What's the energy you're looking for?" }, profileUpdates: { step: 'q3_energy', refining: true } };
      if (l.startsWith('refine:freetext')) return { response: { text: "Tell me what you're looking for — anything goes." }, profileUpdates: { step: 'refine_freetext' } };
      return {
        response: { text: `Here are more experiences in ${DESTINATION}:`, chips: [{ label: '✏️ Adjust my picks', value: 'refine' }], showMore: true },
        profileUpdates: { step: 'results' },
      };
    }

    case 'refine_freetext': {
      return {
        response: { text: buildRecsIntro(profile), chips: [{ label: 'See more options', value: 'show-more' }, { label: '✏️ Adjust my picks', value: 'refine' }], freetextQuery: text },
        profileUpdates: { step: 'results', refining: false },
      };
    }
  }
}

const FALLBACK_CARDS: ExperienceCard[] = [
  { id: '1659232', title: 'Croissant & French Pastry Baking Workshop', image: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=600&q=80', rating: 4.98, reviewCount: 312, price: 89, duration: '3 hours', host: 'Hosted by Marie', url: 'https://www.airbnb.com/experiences/1659232' },
  { id: '234396',  title: 'Montmartre Art & History Walking Tour',    image: 'https://images.unsplash.com/photo-1499856871958-5b9627545d1a?w=600&q=80', rating: 4.97, reviewCount: 528, price: 55, duration: '2.5 hours', host: 'Hosted by Pierre', url: 'https://www.airbnb.com/experiences/234396' },
];

const CHAT_INITIAL_MESSAGES: Message[] = [
  { id: 'c1', role: 'agent', text: `I see you're heading to ${BOOKING.destination} for ${BOOKING.nights} nights with ${BOOKING.adults} adults and ${BOOKING.kids} kid — exciting! 🗼\n\nTell me what you're looking for and I'll find the perfect experience. Or answer a few quick questions to get started.`, question: 'Have you been to Paris before?', timestamp: now() },
];

// ── BeloIcon ──────────────────────────────────────────────────────────────────

function BeloIcon({ size = 20, color = '#fff' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <path stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none"
        d="m12.999908 39.6930234.6867258-.8851772c1.5957359-2.0328613 2.5919668-3.8873951 2.9612752-5.511912.2804314-1.2318637.2318527-2.5167089-.4804505-3.5591688-.6801015-.9952012-1.8642067-1.5894421-3.1673665-1.5894421-1.3033438 0-2.487633.5940563-3.1675505 1.5890729-.70991111 1.039137-.76180197 2.3201055-.4810025 3.5580612.36894032 1.6247015 1.3653552 3.4796045 2.9616432 5.5133888l.6867258.8851772.6447715.7192179c1.1495113 1.2599236 2.1735278 2.122579 3.2227536 2.7149739.8151649.4602182 1.6400823.7413704 2.4521191.8358878.8812245.1033783 1.7585848-.0123685 2.559765-.3383795 1.6422905-.6682672 2.8186673-2.1775911 3.0700251-3.9387151.1205267-.8438258.0264975-1.6854363-.2876078-2.572644-.2495178-.7044496-.7667703-1.7805075-1.0418654-2.3950548-1.9094732-4.1561789-3.9589781-8.3688465-6.0912876-12.5211487-.6486357-1.2222643-1.0477537-2.1388241-1.6465227-2.8421661-.743401-.8737317-1.7668654-1.3549948-2.8821508-1.3549948-1.1154695 0-2.1391179.4816323-2.8828868 1.3557332-.60502536.7114646-1.03064081 1.6819288-1.6457867 2.8412431-2.1326775 4.1534098-4.1819984 8.3660775-6.09128759 12.5211487-.28227155.6306079-.79308369 1.6933742-1.04168139 2.3948702-.3141053.8872077-.40813448 1.7288182-.28760784 2.5731978.25117384 1.7609394 1.42736664 3.2700787 3.06965711 3.9385305.81939715.3333951 1.69418134.4397272 2.55958102.3385641.81295679-.0948866 1.63805824-.3760388 2.45248711-.8360724 1.04922578-.5922103 2.07324218-1.4550503 3.22275358-2.7149739z"
      />
    </svg>
  );
}

function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return <>{parts.map((p, i) => p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>)}</>;
}

function StarIcon() {
  return <svg width="11" height="11" viewBox="0 0 24 24" fill="#FF385C"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>;
}

const P2_URL = 'https://www.airbnb.com/s/Paris--France/experiences?place_id=ChIJD7fiBh9u5kcRYJSMaMOCCwQ';

function ExperienceCarousel({ cards, insights }: { cards: ExperienceCard[]; insights: Record<string, Partial<ExperienceCard>> }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [descExpandedId, setDescExpandedId] = useState<string | null>(null);

  return (
    <div className="carousel">
      {cards.map(card => {
        const merged = { ...card, ...insights[card.id] };
        const isWhyExpanded = expandedId === card.id;
        const isDescExpanded = descExpandedId === card.id;
        const description = merged.description ?? '';
        const reason = merged.reason ?? '';
        const quotes = merged.quotes ?? [];
        const isLoading = !insights[card.id] && !!card.expDescription;
        return (
          <div key={card.id} className={`exp-card${isWhyExpanded ? ' exp-card--expanded' : ''}`}>
            <a href={card.url} target="_blank" rel="noopener noreferrer" className="exp-card__link" onClick={() => posthog.capture('concierge_card_clicked', { card_id: card.id, card_title: card.title })}>
              <div className="exp-card__photo-wrap">
                <img className="exp-card__photo" src={card.image} alt={card.title} />
                <div className="exp-card__duration">{card.duration}</div>
              </div>
              <div className="exp-card__info">
                <div className="exp-card__title">{card.title}</div>
                <div className="exp-card__host">{card.host}</div>
                {isLoading && <div className="exp-card__desc-loading">Personalising…</div>}
                {description && (
                  <div className={`exp-card__description-wrap${isDescExpanded ? ' exp-card__description-wrap--expanded' : ''}`}>
                    <div className={`exp-card__description${isDescExpanded ? ' exp-card__description--expanded' : ''}`}>{description}</div>
                    {!isDescExpanded && <button className="exp-card__desc-more" onClick={e => { e.preventDefault(); setDescExpandedId(card.id); }}>See more</button>}
                    {isDescExpanded && <button className="exp-card__desc-more" onClick={e => { e.preventDefault(); setDescExpandedId(null); }}>See less</button>}
                  </div>
                )}
                <div className="exp-card__footer">
                  <div className="exp-card__rating">
                    <StarIcon />
                    <span className="exp-card__rating-num">{card.rating?.toFixed(2)}</span>
                    <span className="exp-card__review-count">({card.reviewCount})</span>
                  </div>
                  <div className="exp-card__price">
                    <span className="exp-card__price-amount">${card.price}</span>
                    <span className="exp-card__price-per"> / person</span>
                  </div>
                </div>
              </div>
            </a>
            {(reason || quotes.length > 0) && (
              <button className="exp-card__why-toggle" onClick={() => { if (!isWhyExpanded) posthog.capture('concierge_why_opened', { card_id: card.id, card_title: card.title }); setExpandedId(isWhyExpanded ? null : card.id); }}>
                <div className="exp-card__why-toggle-left">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.09 6.26L20 10l-5.91 1.74L12 18l-2.09-6.26L4 10l5.91-1.74L12 2z"/><path d="M19 14l.9 2.7L22.5 18l-2.6.3L19 21l-.9-3L15.5 18l2.6-.3L19 14z" opacity=".7"/></svg>
                  <span>{isWhyExpanded ? 'Hide personalisation' : 'Why I picked this'}</span>
                </div>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round"><path d={isWhyExpanded ? 'M18 15l-6-6-6 6' : 'M6 9l6 6 6-6'}/></svg>
              </button>
            )}
            {isWhyExpanded && (
              <div className="exp-card__why">
                {reason && <p className="exp-card__why-reason">{reason}</p>}
                {quotes.length > 0 && (
                  <div className="exp-card__quotes">
                    {quotes.map((q, i) => (
                      <div key={i} className="exp-card__quote">
                        <div className="exp-card__quote-text">"{q.text}"</div>
                        <div className="exp-card__quote-author">— {q.author}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      <a className="exp-card exp-card--see-more" href={P2_URL} target="_blank" rel="noopener noreferrer">
        <div className="exp-card__see-more-inner">
          <div className="exp-card__see-more-circle">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M5 12h14M13 6l6 6-6 6" stroke="#222" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </div>
          <div className="exp-card__see-more-label">Show all experiences in {DESTINATION}</div>
        </div>
      </a>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function ConciergeChat() {
  const [view, setView] = useState<View>('inbox');
  const [dismissed, setDismissed] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [messages, setMessages] = useState<Message[]>(CHAT_INITIAL_MESSAGES);
  const [chips, setChips] = useState<QuickReply[]>(Q1_CHIPS);
  const [pendingSelections, setPendingSelections] = useState<string[]>([]);
  const profileRef = useRef<UserProfile>(INITIAL_PROFILE);
  const shownIdsRef = useRef<string[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [otherInput, setOtherInput] = useState('');
  const [showOther, setShowOther] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [isFetchingExperiences, setIsFetchingExperiences] = useState(false);
  const [cardInsights, setCardInsights] = useState<Record<string, Partial<ExperienceCard>>>({});
  const bottomRef = useRef<HTMLDivElement>(null);
  const otherRef = useRef<HTMLTextAreaElement>(null);

  const generateInsightsForCards = useCallback(async (cards: ExperienceCard[]) => {
    const profile = profileRef.current;
    await Promise.all(cards.map(async (card) => {
      const insight = await generateInsight(card, profile);
      setCardInsights(prev => ({ ...prev, [card.id]: insight }));
    }));
  }, []);

  const currentStep = profileRef.current.step;
  const isActivitiesStep = currentStep === 'q4_activities';
  const isConstraintsStep = currentStep === 'q5_constraints';
  const isMultiSelectStep = isActivitiesStep || isConstraintsStep;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping, pendingSelections]);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const currentStepAtSend = profileRef.current.step;
    const currentChipsAtSend = chips;
    const STEP_LABELS: Partial<Record<ConversationStep, string>> = {
      q1_familiarity: 'Have you been to Paris before?',
      q2_occasion:    'Is this trip celebrating anything special?',
      q3_energy:      'What kind of energy are you looking for?',
      q4_activities:  'What do you most enjoy doing when you travel?',
      q5_constraints: 'Any special considerations to keep in mind?',
      q6_budget:      'How do you feel about price?',
    };
    setMessages(prev => [...prev, { id: Date.now().toString(), role: 'user', text: trimmed, timestamp: now(), editStep: currentStepAtSend, editChips: currentChipsAtSend, editLabel: STEP_LABELS[currentStepAtSend] }]);
    setChips([]);
    setPendingSelections([]);
    setInputValue('');
    setOtherInput('');
    setShowOther(false);
    setIsTyping(true);

    await new Promise(r => setTimeout(r, 1100));

    const { response, profileUpdates } = getAgentResponse(trimmed, profileRef.current);
    const updatedProfile = { ...profileRef.current, ...profileUpdates };
    if (Object.keys(profileUpdates).length > 0) profileRef.current = updatedProfile;

    let cards = response.cards;
    const stepChangedToResults = profileUpdates.step === 'results';
    const shouldFetch = stepChangedToResults && !cards;
    const isShowMore = response.showMore === true;
    if (shouldFetch || isShowMore) {
      if (!isShowMore) shownIdsRef.current = [];
      setIsTyping(false);
      setIsFetchingExperiences(true);
      try {
        cards = await fetchExperiences(updatedProfile, isShowMore ? shownIdsRef.current : [], response.freetextQuery);
        shownIdsRef.current = [...shownIdsRef.current, ...cards.map(c => c.id)];
        posthog.capture('concierge_results_shown', {
          card_ids: cards.map(c => c.id),
          card_titles: cards.map(c => c.title),
          is_show_more: isShowMore,
          familiarity: updatedProfile.familiarity,
          occasion: updatedProfile.occasion,
          energy: updatedProfile.energy,
          activities: updatedProfile.activities,
          budget: updatedProfile.budget,
        });
        generateInsightsForCards(cards);
      } catch {
        cards = FALLBACK_CARDS;
      }
      setIsFetchingExperiences(false);
    }

    setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'agent', text: response.text, question: response.question, cards, timestamp: now() }]);
    setChips(response.chips ?? []);
    setIsTyping(false);
  }

  function confirmSelections() {
    if (pendingSelections.length === 0) return;
    sendMessage(`${isActivitiesStep ? 'activities' : 'constraints'}: ${pendingSelections.join(', ')}`);
  }

  function toggleSelection(value: string) {
    if (isConstraintsStep) {
      if (value === 'none') { sendMessage('constraints: none'); }
      else { setPendingSelections(prev => { const without = prev.filter(v => v !== 'none'); return without.includes(value) ? without.filter(v => v !== value) : [...without, value]; }); }
    } else if (isActivitiesStep) {
      setPendingSelections(prev => { if (prev.includes(value)) return prev.filter(v => v !== value); if (prev.length >= 3) return prev; return [...prev, value]; });
    }
  }

  const activitiesAtMax = isActivitiesStep && pendingSelections.length >= 3;

  if (view === 'inbox') {
    return (
      <div className="root">
        <div className="header">
          <button className="header__back" aria-label="Back">
            <svg width="10" height="16" viewBox="0 0 10 16" fill="none"><path d="M8.5 1.5L1.5 8L8.5 14.5" stroke="#222" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </button>
          <div className="header__center">
            <div className="header__avatar header__avatar--airbnb"><BeloIcon size={18} /></div>
            <div>
              <div className="header__name">Airbnb Concierge</div>
              <div className="header__sub">Official account</div>
            </div>
          </div>
          <div className="header__spacer" />
        </div>

        <div className="thread">
          {INBOX_MESSAGES.map(m => (
            <div key={m.id} className={`row row--${m.from === 'user' ? 'user' : 'agent'}`}>
              {m.from !== 'user' && <div className="avatar avatar--airbnb"><BeloIcon size={14} /></div>}
              <div className="col">
                <div className={`bubble bubble--${m.from === 'user' ? 'user' : 'agent'}`}>{m.text}</div>
                <div className={`time time--${m.from === 'user' ? 'user' : 'agent'}`}>{m.time}</div>
              </div>
            </div>
          ))}

          {!dismissed && (
            <div className="suggested-wrap">
              <div className="suggested-label">
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none"><path d="M8 1l1.545 4.753H15l-4.045 2.94L12.5 13.5 8 10.56 3.5 13.5l1.545-4.807L1 5.753h5.455Z" fill="#717171"/></svg>
                Suggested
                <span className="suggested-time">7:53 PM</span>
              </div>
              <div className="suggested-card">
                <button className="suggested-dismiss" onClick={() => setDismissed(true)} aria-label="Dismiss">
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none"><path d="M2 2l12 12M14 2L2 14" stroke="#717171" strokeWidth="2" strokeLinecap="round"/></svg>
                </button>
                <div className="suggested-card__body">
                  <div className="suggested-card__text">
                    <div className="suggested-card__title">Find the perfect experience</div>
                    <div className="suggested-card__sub">for your upcoming trip to {DESTINATION}</div>
                  </div>
                  <div className="suggested-card__belo"><BeloIcon size={22} color="#FF385C" /></div>
                </div>
                <button className="suggested-cta" onClick={() => { posthog.capture('concierge_chat_started'); setView('chat'); }}>Continue</button>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <div className="composer">
          <textarea className="composer__input" placeholder="Message Airbnb…" rows={1} readOnly />
          <button className="composer__send composer__send--disabled" aria-label="Send">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M22 2L11 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M22 2L15 22L11 13L2 9L22 2Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </button>
        </div>
        {STYLES}
      </div>
    );
  }

  return (
    <div className="root">
      <div className="header">
        <button className="header__back" onClick={() => setView('inbox')} aria-label="Back">
          <svg width="10" height="16" viewBox="0 0 10 16" fill="none"><path d="M8.5 1.5L1.5 8L8.5 14.5" stroke="#222" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </button>
        <button className="header__center header__center--btn" onClick={() => setShowInfo(true)}>
          <div className="header__avatar header__avatar--concierge"><BeloIcon size={20} color="#fff" /></div>
          <div>
            <div className="header__name">Experiences Concierge</div>
            <div className="header__status"><span className="status-dot" />Active now</div>
          </div>
          <svg width="8" height="14" viewBox="0 0 8 14" fill="none" style={{marginLeft: 2, flexShrink: 0}}><path d="M1 1l6 6-6 6" stroke="#717171" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </button>
        <div className="header__spacer" />
      </div>

      <div className="thread">
        {messages.map((msg, idx) => {
          const isLastAgent = msg.role === 'agent' && idx === messages.length - 1;
          return (
            <div key={msg.id} className="msg-group">
              <div className={`row row--${msg.role}`}>
                {msg.role === 'agent' && <div className="avatar avatar--concierge"><BeloIcon size={16} color="#fff" /></div>}
                <div className="col">
                  <div className={`bubble bubble--${msg.role}`}><RichText text={msg.text} /></div>
                  <div className={`bubble-meta bubble-meta--${msg.role}`}>
                    {!msg.cards && <span className="time">{msg.timestamp}</span>}
                    {msg.role === 'user' && msg.editLabel && (
                      <button className="edit-btn" onClick={() => setEditingMsg(msg)} aria-label="Edit answer">
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        Edit
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {msg.cards && (
                <>
                  <ExperienceCarousel cards={msg.cards} insights={cardInsights} />
                  <div className="carousel-time">{msg.timestamp}</div>
                  {isLastAgent && chips.length > 0 && !isTyping && (
                    <div className="results-actions">
                      {chips.map(c => <button key={c.value} className="results-action-btn" onClick={() => sendMessage(c.value)}>{c.label}</button>)}
                    </div>
                  )}
                </>
              )}
              {msg.question && isLastAgent && chips.length > 0 && !isTyping && !msg.cards && (
                <div className="inline-question-card">
                  <div className="iqc__heading">{msg.question}</div>
                  {(currentStep === 'q1_familiarity' || currentStep === 'q3_energy') && (
                    <div className="iqc__options">
                      {(currentStep === 'q1_familiarity' ? Q1_FAMILIARITY_CARDS : Q3_ENERGY_CARDS).map(card => (
                        <button key={card.value} className="iqc__option" onClick={() => sendMessage(card.value)}>
                          <span className="iqc__option-title">{card.heading}</span>
                          <span className="iqc__option-sub">{card.subheading}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {currentStep === 'q4_activities' && (
                    <div className="iqc__activity-grid">
                      {Q4_CHIPS.map(c => {
                        const isSelected = pendingSelections.includes(c.value);
                        const isDisabled = activitiesAtMax && !isSelected;
                        return (
                          <button key={c.value} className={`iqc__activity${isSelected ? ' iqc__activity--on' : ''}${isDisabled ? ' iqc__activity--dim' : ''}`} onClick={() => toggleSelection(c.value)}>
                            <div className="iqc__activity-icon"><ActivityIcon value={c.value} selected={isSelected} /></div>
                            <div className="iqc__activity-label">{c.label}</div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {currentStep !== 'q1_familiarity' && currentStep !== 'q3_energy' && currentStep !== 'q4_activities' && (
                    <div className="iqc__options">
                      {chips.filter(c => c.value !== 'none' || currentStep === 'q2_occasion').map(c => (
                        <button key={c.value} className={`iqc__option${pendingSelections.includes(c.value) ? ' iqc__option--on' : ''}`} onClick={() => isMultiSelectStep ? toggleSelection(c.value) : sendMessage(c.value)}>
                          <span className="iqc__option-title">{c.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {currentStep !== 'results' && (
                    <div className="iqc__other">
                      {!showOther ? (
                        <button className="iqc__other-btn" onClick={() => { setShowOther(true); setTimeout(() => otherRef.current?.focus(), 50); }}>Something else — describe it</button>
                      ) : (
                        <div className="iqc__other-input-wrap">
                          <textarea ref={otherRef} className="iqc__other-input" placeholder="Describe what you're looking for…" value={otherInput} rows={2} onChange={e => setOtherInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && otherInput.trim()) { e.preventDefault(); sendMessage(otherInput); } }} />
                          <button className={`iqc__other-send${!otherInput.trim() ? ' iqc__other-send--disabled' : ''}`} disabled={!otherInput.trim()} onClick={() => sendMessage(otherInput)}>Send</button>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="iqc__footer">
                    {isConstraintsStep && !showOther && <button className="iqc__skip" onClick={() => sendMessage('constraints: none')}>None of these apply — skip</button>}
                    {(isActivitiesStep || isConstraintsStep) && pendingSelections.length > 0 && <button className="iqc__confirm" onClick={confirmSelections}>Continue →</button>}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {(isTyping || isFetchingExperiences) && (
          <div className="row row--agent">
            <div className="avatar avatar--concierge"><BeloIcon size={16} color="#fff" /></div>
            <div className="typing-wrap">
              <div className="bubble bubble--agent bubble--typing"><span className="dot"/><span className="dot"/><span className="dot"/></div>
              {isFetchingExperiences && <div className="typing-label">Finding great experiences tailored to your tastes</div>}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="composer">
        <textarea className="composer__input" placeholder="Describe what you're looking for…" value={inputValue} rows={1} onChange={e => setInputValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(inputValue); } }} />
        <button className={`composer__send${!inputValue.trim() || isTyping ? ' composer__send--disabled' : ''}`} disabled={!inputValue.trim() || isTyping} onClick={() => sendMessage(inputValue)} aria-label="Send">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>

      {editingMsg && (
        <div className="info-overlay" onClick={() => setEditingMsg(null)}>
          <div className="info-panel edit-panel" onClick={e => e.stopPropagation()}>
            <button className="info-panel__close" onClick={() => setEditingMsg(null)} aria-label="Close">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M2 2l12 12M14 2L2 14" stroke="#222" strokeWidth="2" strokeLinecap="round"/></svg>
            </button>
            <div className="info-panel__body">
              <p className="edit-panel__question">{editingMsg.editLabel}</p>
              <p className="edit-panel__current">Your answer: <strong>{editingMsg.text.startsWith('activities:') || editingMsg.text.startsWith('constraints:') ? editingMsg.text.replace(/^(activities|constraints):\s*/, '').split(',').map(s => s.trim()).join(', ') : editingMsg.text}</strong></p>
              <div className="edit-panel__options">
                {(editingMsg.editChips ?? []).map(c => (
                  <button key={c.value} className={`iqc__option edit-panel__opt${editingMsg.text === c.value || editingMsg.text.includes(c.value) ? ' iqc__option--on' : ''}`} onClick={() => { setEditingMsg(null); sendMessage(c.value); }}>
                    <span className="iqc__option-title">{c.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {showInfo && (
        <div className="info-overlay" onClick={() => setShowInfo(false)}>
          <div className="info-panel" onClick={e => e.stopPropagation()}>
            <button className="info-panel__close" onClick={() => setShowInfo(false)} aria-label="Close">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M2 2l12 12M14 2L2 14" stroke="#222" strokeWidth="2" strokeLinecap="round"/></svg>
            </button>
            <div className="info-panel__body">
              <h2 className="info-panel__title">Welcome to the Experiences Concierge</h2>
              <p className="info-panel__text">This conversation was started by our AI Concierge but you can ask for a person at any time.</p>
              <p className="info-panel__text">The AI Concierge will do its best to get you quick answers and personalised recommendations but it might not always get things right. <span className="info-panel__link">Learn more</span> about how it works and how it uses info from your account and reservations.</p>
              <div className="info-panel__section">
                <div className="info-panel__section-title">Message actions</div>
                <div className="info-panel__actions">
                  <div className="info-panel__action"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#222" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><span>Mark as unread</span></div>
                  <div className="info-panel__action"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#222" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg><span>Star</span></div>
                  <div className="info-panel__action"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#222" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg><span>Archive</span></div>
                </div>
              </div>
              <div className="info-panel__section">
                <div className="info-panel__section-title">More information</div>
                <p className="info-panel__text">We may analyze customer support messages for safety, support, product enhancement, or other purposes. <span className="info-panel__link">Learn more</span></p>
                <p className="info-panel__text">You can exercise your rights over how we process your support messages, including the use of your information to develop and improve AI models. <span className="info-panel__link">Learn more</span></p>
              </div>
            </div>
          </div>
        </div>
      )}

      {STYLES}
    </div>
  );
}

const STYLES = (
  <style>{`
    .root { display:flex; flex-direction:column; height:100vh; background:#fff; font-family:"Airbnb Cereal VF",Circular,-apple-system,BlinkMacSystemFont,Roboto,"Helvetica Neue",sans-serif; font-size:14px; color:#222; }
    .header { display:flex; align-items:center; padding:14px 16px; border-bottom:1px solid #EBEBEB; flex-shrink:0; gap:12px; }
    .header__back { background:none; border:none; cursor:pointer; padding:4px 8px 4px 0; display:flex; align-items:center; }
    .header__center { display:flex; align-items:center; gap:10px; flex:1; justify-content:center; }
    .header__spacer { width:34px; }
    .header__avatar { width:40px; height:40px; border-radius:50%; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
    .header__avatar--airbnb { background:#FF385C; }
    .header__avatar--concierge { background:#222; position:relative; }
    .header__avatar--concierge::after { content:''; position:absolute; bottom:0; right:0; width:13px; height:13px; border-radius:50%; background:#FF385C url("data:image/svg+xml,%3Csvg width='9' height='9' viewBox='0 0 24 24' fill='white' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M12 2l2.09 6.26L20 10l-5.91 1.74L12 18l-2.09-6.26L4 10l5.91-1.74L12 2z'/%3E%3C/svg%3E") center/7px no-repeat; border:2px solid #fff; }
    .header__name { font-size:15px; font-weight:600; text-align:center; }
    .header__sub { font-size:12px; color:#717171; text-align:center; }
    .header__status { display:flex; align-items:center; gap:5px; font-size:12px; color:#717171; justify-content:center; }
    .status-dot { width:7px; height:7px; border-radius:50%; background:#008A05; display:inline-block; }
    .thread { flex:1; overflow-y:auto; padding:20px 16px 8px; display:flex; flex-direction:column; gap:14px; }
    .msg-group { display:flex; flex-direction:column; gap:8px; }
    .row { display:flex; align-items:flex-end; gap:8px; }
    .row--user { flex-direction:row-reverse; }
    .avatar { width:30px; height:30px; border-radius:50%; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
    .avatar--airbnb { background:#FF385C; }
    .avatar--concierge { background:#222; position:relative; }
    .avatar--concierge::after { content:''; position:absolute; bottom:-1px; right:-1px; width:11px; height:11px; border-radius:50%; background:#FF385C url("data:image/svg+xml,%3Csvg width='7' height='7' viewBox='0 0 24 24' fill='white' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M12 2l2.09 6.26L20 10l-5.91 1.74L12 18l-2.09-6.26L4 10l5.91-1.74L12 2z'/%3E%3C/svg%3E") center/6px no-repeat; border:1.5px solid #fff; }
    .col { display:flex; flex-direction:column; gap:3px; max-width:74%; }
    .row--user .col { align-items:flex-end; }
    .bubble { padding:11px 15px; border-radius:18px; font-size:14px; line-height:1.5; white-space:pre-line; word-break:break-word; }
    .bubble--agent { background:#F5F5F5; color:#222; border-bottom-left-radius:4px; }
    .bubble--user  { background:#222; color:#fff; border-bottom-right-radius:4px; }
    .time { font-size:11px; color:#B0B0B0; padding:0 4px; }
    .time--user { text-align:right; }
    .carousel-time { font-size:11px; color:#B0B0B0; padding:0 4px; margin-left:38px; }
    .bubble--typing { display:flex; align-items:center; gap:4px; padding:13px 16px; }
    .typing-wrap { display:flex; flex-direction:column; gap:6px; }
    .typing-label { font-size:11px; color:#717171; padding-left:2px; }
    .dot { width:6px; height:6px; border-radius:50%; background:#B0B0B0; display:inline-block; animation:bounce 1.2s ease-in-out infinite; }
    .dot:nth-child(2) { animation-delay:.2s; }
    .dot:nth-child(3) { animation-delay:.4s; }
    @keyframes bounce { 0%,60%,100% { transform:translateY(0); } 30% { transform:translateY(-5px); } }
    .carousel { display:flex; gap:12px; overflow-x:auto; align-items:stretch; padding:2px 16px 4px 38px; scrollbar-width:none; -webkit-overflow-scrolling:touch; scroll-snap-type:x mandatory; }
    .carousel::-webkit-scrollbar { display:none; }
    .exp-card { flex-shrink:0; width:240px; border-radius:12px; border:1px solid #EBEBEB; overflow:hidden; color:inherit; display:flex; flex-direction:column; scroll-snap-align:start; transition:box-shadow 0.15s; }
    .exp-card:hover { box-shadow:0 6px 20px rgba(0,0,0,0.1); }
    .exp-card__photo-wrap { position:relative; width:100%; aspect-ratio:4/3; overflow:hidden; background:#F0F0F0; }
    .exp-card__photo { width:100%; height:100%; object-fit:cover; display:block; }
    .exp-card__duration { position:absolute; bottom:8px; left:8px; background:rgba(0,0,0,0.65); color:#fff; font-size:11px; font-weight:500; padding:3px 7px; border-radius:20px; backdrop-filter:blur(4px); }
    .exp-card__info { padding:10px 12px 12px; display:flex; flex-direction:column; gap:3px; flex:1; }
    .exp-card__title { font-size:13px; font-weight:600; color:#222; line-height:1.35; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; min-height:calc(13px * 1.35 * 2); }
    .exp-card__host { font-size:12px; color:#717171; margin-top:1px; }
    .exp-card__desc-loading { font-size:11px; color:#B0B0B0; margin-top:8px; font-style:italic; min-height:74px; }
    .exp-card__description-wrap { margin-top:8px; min-height:74px; }
    .exp-card__description-wrap--expanded { min-height:0; }
    .exp-card__description { font-size:12px; color:#444; line-height:1.55; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
    .exp-card__description--expanded { display:block; overflow:visible; -webkit-line-clamp:unset; }
    .exp-card__desc-more { background:none; border:none; padding:3px 0 0; margin:0; font-size:12px; font-weight:600; color:#222; cursor:pointer; font-family:inherit; text-decoration:underline; text-underline-offset:2px; }
    .exp-card__desc-more:hover { color:#FF385C; }
    .exp-card__footer { display:flex; align-items:center; justify-content:space-between; margin-top:auto; padding-top:6px; }
    .exp-card__rating { display:flex; align-items:center; gap:3px; }
    .exp-card__rating-num { font-size:12px; font-weight:600; color:#222; }
    .exp-card__review-count { font-size:11px; color:#717171; }
    .exp-card__price { text-align:right; }
    .exp-card__price-amount { font-size:13px; font-weight:600; color:#222; }
    .exp-card__price-per { font-size:11px; color:#717171; }
    .exp-card__link { text-decoration:none; color:inherit; display:flex; flex-direction:column; }
    .exp-card__why-toggle { display:flex; align-items:center; justify-content:space-between; padding:10px 12px; background:#FF385C; border:none; font-size:12px; font-weight:700; color:#fff; cursor:pointer; font-family:inherit; width:100%; gap:6px; transition:background .12s; letter-spacing:0.01em; }
    .exp-card__why-toggle:hover { background:#E61E4D; }
    .exp-card__why-toggle-left { display:flex; align-items:center; gap:5px; }
    .exp-card__why { padding:12px 12px 14px; border-top:1px solid #EBEBEB; display:flex; flex-direction:column; gap:10px; }
    .exp-card__why-reason { font-size:12px; color:#444; line-height:1.5; margin:0; font-style:italic; }
    .exp-card__quotes { display:flex; flex-direction:column; gap:8px; }
    .exp-card__quote { background:#F7F7F7; border-radius:8px; padding:8px 10px; }
    .exp-card__quote-text { font-size:11px; color:#222; line-height:1.5; display:-webkit-box; -webkit-line-clamp:4; -webkit-box-orient:vertical; overflow:hidden; }
    .exp-card__quote-author { font-size:10px; color:#717171; margin-top:4px; font-weight:500; }
    .exp-card--expanded { width:260px; }
    .exp-card--see-more { background:#F7F7F7; border:1.5px solid #EBEBEB; justify-content:center; align-items:center; min-height:180px; }
    .exp-card--see-more:hover { transform:translateY(-2px); box-shadow:0 6px 20px rgba(0,0,0,0.1); background:#f0f0f0; }
    .exp-card__see-more-inner { display:flex; flex-direction:column; align-items:center; gap:12px; padding:20px; text-align:center; }
    .exp-card__see-more-circle { width:48px; height:48px; border-radius:50%; border:1.5px solid #222; display:flex; align-items:center; justify-content:center; }
    .exp-card__see-more-label { font-size:13px; font-weight:600; color:#222; line-height:1.35; }
    .suggested-wrap { display:flex; flex-direction:column; gap:6px; margin-top:4px; }
    .suggested-label { display:flex; align-items:center; gap:5px; font-size:12px; color:#717171; font-weight:500; padding-left:38px; }
    .suggested-time { margin-left:4px; font-weight:400; }
    .suggested-card { background:#fff; border:1px solid #DDDDDD; border-radius:16px; padding:18px 18px 14px; position:relative; box-shadow:0 2px 8px rgba(0,0,0,0.07); margin-left:38px; margin-right:16px; }
    .suggested-dismiss { position:absolute; top:12px; right:12px; background:#F7F7F7; border:none; border-radius:50%; width:26px; height:26px; display:flex; align-items:center; justify-content:center; cursor:pointer; }
    .suggested-card__body { display:flex; align-items:center; justify-content:space-between; margin-bottom:16px; padding-right:24px; }
    .suggested-card__title { font-size:16px; font-weight:700; color:#222; line-height:1.3; }
    .suggested-card__sub { font-size:13px; color:#717171; margin-top:3px; }
    .suggested-card__belo { width:44px; height:44px; border-radius:50%; background:#FFF0E0; display:flex; align-items:center; justify-content:center; flex-shrink:0; margin-left:12px; }
    .suggested-cta { width:100%; background:#222; color:#fff; border:none; border-radius:10px; padding:14px; font-size:15px; font-weight:600; font-family:inherit; cursor:pointer; transition:background 0.15s; }
    .suggested-cta:hover { background:#111; }
    .inline-question-card { margin:8px 0 4px 38px; background:#fff; border:1.5px solid #DDDDDD; border-radius:16px; overflow:hidden; box-shadow:0 2px 12px rgba(0,0,0,0.07); }
    .iqc__heading { font-size:15px; font-weight:700; color:#222; padding:16px 18px 12px; line-height:1.3; }
    .iqc__options { display:flex; flex-direction:column; border-top:1px solid #F0F0F0; }
    .iqc__option { display:flex; flex-direction:column; align-items:flex-start; gap:2px; width:100%; border:none; background:#fff; padding:13px 18px; text-align:left; cursor:pointer; font-family:inherit; transition:background .1s; border-bottom:1px solid #F5F5F5; }
    .iqc__option:last-child { border-bottom:none; }
    .iqc__option:hover { background:#FAFAFA; }
    .iqc__option--on { background:#FFF0F2; }
    .iqc__option--on:hover { background:#FFE4E8; }
    .iqc__option-title { font-size:14px; font-weight:500; color:#222; line-height:1.3; }
    .iqc__option-sub { font-size:12px; color:#717171; }
    .iqc__option--on .iqc__option-title { color:#E61E4D; }
    .iqc__activity-grid { display:grid; grid-template-columns:1fr 1fr; gap:1px; background:#F0F0F0; border-top:1px solid #F0F0F0; }
    .iqc__activity { display:flex; flex-direction:column; align-items:flex-start; gap:8px; border:none; background:#fff; padding:14px 14px 12px; text-align:left; cursor:pointer; font-family:inherit; transition:background .1s; }
    .iqc__activity:hover { background:#FAFAFA; }
    .iqc__activity--on { background:#FFF0F2; }
    .iqc__activity--on:hover { background:#FFE4E8; }
    .iqc__activity--dim { opacity:0.35; cursor:default; }
    .iqc__activity--dim:hover { background:#fff; }
    .iqc__activity-icon { display:flex; }
    .iqc__activity-label { font-size:12px; font-weight:500; color:#222; line-height:1.3; }
    .iqc__activity--on .iqc__activity-label { color:#E61E4D; font-weight:600; }
    .iqc__other { padding:12px 18px; border-top:1px solid #F0F0F0; }
    .iqc__other-btn { background:none; border:none; padding:0; font-size:13px; color:#717171; cursor:pointer; font-family:inherit; text-decoration:underline; text-underline-offset:2px; }
    .iqc__other-btn:hover { color:#222; }
    .iqc__other-input-wrap { display:flex; flex-direction:column; gap:8px; }
    .iqc__other-input { width:100%; border:1.5px solid #DDDDDD; border-radius:10px; padding:10px 14px; font-size:14px; font-family:inherit; color:#222; resize:none; outline:none; line-height:1.4; box-sizing:border-box; }
    .iqc__other-input:focus { border-color:#FF385C; }
    .iqc__other-send { align-self:flex-end; background:#222; color:#fff; border:none; border-radius:20px; padding:8px 20px; font-size:13px; font-weight:600; font-family:inherit; cursor:pointer; transition:background .15s; }
    .iqc__other-send:hover { background:#000; }
    .iqc__other-send--disabled { background:#DDDDDD !important; cursor:default; }
    .iqc__footer { display:flex; align-items:center; justify-content:space-between; padding:10px 18px 14px; gap:10px; }
    .iqc__footer:empty { display:none; }
    .iqc__skip { background:none; border:none; padding:0; font-size:13px; color:#717171; cursor:pointer; font-family:inherit; text-decoration:underline; text-underline-offset:2px; }
    .iqc__skip:hover { color:#222; }
    .iqc__confirm { margin-left:auto; background:#FF385C; color:#fff; border:none; border-radius:10px; padding:11px 22px; font-size:14px; font-weight:600; font-family:inherit; cursor:pointer; transition:background .15s; }
    .iqc__confirm:hover { background:#E61E4D; }
    .bubble-meta { display:flex; align-items:center; gap:8px; padding:0 4px; }
    .bubble-meta--user { flex-direction:row-reverse; }
    .bubble-meta .time { font-size:11px; color:#B0B0B0; }
    .edit-btn { display:flex; align-items:center; gap:3px; background:none; border:none; padding:0; margin:0; cursor:pointer; font-size:11px; color:#C0C0C0; font-family:inherit; transition:color .15s; }
    .edit-btn:hover { color:#888; }
    .edit-panel__question { font-size:12px; color:#717171; margin:0 0 4px; text-transform:uppercase; letter-spacing:0.04em; font-weight:600; }
    .edit-panel__current { font-size:15px; color:#222; margin:0 0 20px; line-height:1.4; }
    .edit-panel__options { display:flex; flex-direction:column; border:1px solid #EBEBEB; border-radius:12px; overflow:hidden; }
    .edit-panel__opt { border-radius:0 !important; border-left:none !important; border-right:none !important; }
    .edit-panel__opt:first-child { border-top:none !important; }
    .results-actions { display:flex; gap:8px; flex-wrap:wrap; padding:4px 0 2px 38px; }
    .results-action-btn { background:#fff; border:1.5px solid #DDDDDD; border-radius:20px; padding:9px 16px; font-size:13px; font-weight:500; color:#222; font-family:inherit; cursor:pointer; transition:border-color .15s,background .15s; white-space:nowrap; }
    .results-action-btn:hover { border-color:#222; background:#FAFAFA; }
    .info-overlay { position:fixed; inset:0; z-index:200; background:rgba(0,0,0,0.45); display:flex; align-items:flex-end; justify-content:center; }
    @media (min-width:520px) { .info-overlay { align-items:center; padding:0 32px; } .info-panel { border-radius:16px; max-height:80vh; width:420px; max-width:100%; } }
    .info-panel { background:#fff; width:100%; max-height:90vh; border-radius:20px 20px 0 0; overflow-y:auto; position:relative; box-shadow:0 -4px 24px rgba(0,0,0,0.15); animation:slide-up 0.22s ease; }
    @keyframes slide-up { from { transform:translateY(40px); opacity:0; } to { transform:translateY(0); opacity:1; } }
    .info-panel__close { position:absolute; top:16px; right:16px; background:#F5F5F5; border:none; border-radius:50%; width:30px; height:30px; display:flex; align-items:center; justify-content:center; cursor:pointer; }
    .info-panel__close:hover { background:#EBEBEB; }
    .info-panel__body { padding:24px 20px 32px; }
    .info-panel__title { font-size:18px; font-weight:700; color:#222; margin:0 0 12px; }
    .info-panel__text { font-size:14px; color:#444; line-height:1.6; margin:0 0 12px; }
    .info-panel__link { text-decoration:underline; color:#222; cursor:pointer; }
    .info-panel__section { margin-top:24px; }
    .info-panel__section-title { font-size:16px; font-weight:700; color:#222; margin-bottom:16px; }
    .info-panel__actions { display:flex; flex-direction:column; gap:20px; }
    .info-panel__action { display:flex; align-items:center; gap:14px; font-size:15px; color:#222; }
    .header__center--btn { background:none; border:none; cursor:pointer; font-family:inherit; flex:1; justify-content:center; display:flex; align-items:center; gap:10px; padding:0; -webkit-tap-highlight-color:transparent; }
    .header__center--btn:hover .header__name { text-decoration:underline; }
    .composer { display:flex; align-items:center; gap:10px; padding:10px 14px 20px; border-top:1px solid #EBEBEB; flex-shrink:0; }
    .composer__input { flex:1; border:1.5px solid #DDDDDD; border-radius:20px; padding:12px 18px; font-size:15px; font-family:inherit; color:#222; resize:none; outline:none; line-height:1.4; max-height:120px; overflow-y:auto; transition:border-color .15s; }
    .composer__input:focus { border-color:#B0B0B0; }
    .composer__input::placeholder { color:#B0B0B0; }
    .composer__send { width:36px; height:36px; border-radius:50%; background:#222; border:none; cursor:pointer; display:flex; align-items:center; justify-content:center; color:#fff; flex-shrink:0; transition:background .15s; }
    .composer__send:hover:not(:disabled) { background:#000; }
    .composer__send--disabled { background:transparent !important; cursor:default; color:#B0B0B0; }
  `}</style>
);
