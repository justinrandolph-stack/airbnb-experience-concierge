import type { VercelRequest, VercelResponse } from '@vercel/node';
import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

interface InsightRequest {
  card: {
    id: string;
    title: string;
    expDescription?: string;
    reviews?: { text: string; author: string }[];
  };
  profile: {
    familiarity: string | null;
    occasion: string | null;
    energy: string | null;
    activities: string[];
    constraints: string[];
    budget: string | null;
  };
}

const OPENERS = [
  'Lead with what makes this experience unique for this guest.',
  'Lead with the sensory or emotional pull of this experience.',
  'Lead with a specific detail from the listing that matches what this guest is after.',
  'Lead with the host or the setting — what makes the experience feel alive.',
  'Lead with what the guest will walk away having felt or learned.',
];

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { card, profile } = req.body as InsightRequest;

  const profileLines = [
    profile.familiarity === 'first-time' ? 'First-time visitor to Paris' : null,
    profile.familiarity === 'second-visit' ? 'Returning visitor (second trip)' : null,
    profile.familiarity === 'frequent' ? 'Frequent visitor who knows Paris well' : null,
    profile.occasion && profile.occasion !== 'none' ? `Occasion: ${profile.occasion}` : null,
    profile.energy ? `Trip vibe: ${profile.energy}` : null,
    profile.activities.length > 0 ? `Interests: ${profile.activities.join(', ')}` : null,
    profile.constraints.filter(c => c !== 'none').length > 0
      ? `Considerations: ${profile.constraints.filter(c => c !== 'none').join(', ')}` : null,
  ].filter(Boolean).join('\n');

  const reviewSnippets = (card.reviews ?? [])
    .map(r => `"${r.text}" — ${r.author}`)
    .join('\n');

  const opener = OPENERS[Math.abs(card.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % OPENERS.length];

  const prompt = `You are a world-class travel concierge writing personalised card copy for a specific guest.

EXPERIENCE
Title: "${card.title}"
Description: ${card.expDescription ?? ''}
${reviewSnippets ? `\nTop guest reviews:\n${reviewSnippets}` : ''}

GUEST PROFILE
${profileLines}

WRITING INSTRUCTION: ${opener}
Never open with a clause about what the guest already knows or has done (e.g. "Since you know Paris…", "As a returning visitor…", "Given your familiarity…"). Do not start multiple sentences with the same phrase. Write in second person. Sound like a trusted friend, not a brochure. No generic praise. No emojis.

Return a JSON object with exactly these keys:
- "description": 3 sentences (~55 words). Reference specific details from the experience AND the guest profile.
- "highlight": punchy one-liner under 70 chars — a crisp fit badge. No quotes, no emojis.
- "reason": one sentence starting with "I picked this because" tying a concrete listing detail to something the guest wanted.
- "quotes": array of up to 2 objects {text, author} from the reviews above. Return [] if none.

Return only valid JSON, nothing else.`;

  try {
    const message = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 500,
      temperature: 0.6,
      system: 'You are a travel concierge. Always return valid JSON with no markdown, no code fences.',
      messages: [{ role: 'user', content: prompt }],
    });

    let raw = ((message.content[0] as { text: string }).text ?? '').trim()
      .replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) raw = m[0];

    res.json(JSON.parse(raw));
  } catch (err) {
    console.error('[insights] failed', err);
    res.status(500).json({ error: 'Insight generation failed' });
  }
}
