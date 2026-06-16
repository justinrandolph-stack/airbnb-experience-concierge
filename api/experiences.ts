import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readFileSync } from 'fs';
import { join } from 'path';

interface ExperiencesRequest {
  location: string;
  energy?: string;
  activities?: string[];
  constraints?: string[];
  occasion?: string;
  budget?: string;
  familiarity?: string;
  excludeIds?: string[];
  freetext?: string;
}

interface CatalogueEntry {
  id: string;
  content: string;
}

interface EnrichmentEntry {
  id: string;
  firstTimerSeats: number;
  returningSeats: number;
  pdpConversion: number;
  l1Category: string;
  tier: string;
  firstTimerPct: number;
  returningPct: number;
  conversionPct: number;
}

interface StaticListing {
  id: string;
  title: string | null;
  image: string | null;
  rating: number | null;
  reviewCount: number | null;
  price: number;
  duration: string | null;
  host: string | null;
  url: string;
  expDescription: string;
  reviews: { text: string; author: string }[];
}

// ── Data loading ──────────────────────────────────────────────────────────────

const DATA_DIR = join(__dirname, '../data');

function parseCsvRow(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      fields.push(current); current = '';
    } else { current += ch; }
  }
  fields.push(current);
  return fields;
}

function percentileRank(values: number[], value: number): number {
  if (values.length === 0) return 0;
  return values.filter(v => v < value).length / values.length;
}

let _catalogue: CatalogueEntry[] | null = null;
function getCatalogue(): CatalogueEntry[] {
  if (_catalogue) return _catalogue;
  const raw = readFileSync(join(DATA_DIR, 'paris-experiences.csv'), 'utf-8');
  _catalogue = raw.split('\n').slice(1).filter(l => l.trim()).map(line => {
    const [id, title, description, reviews] = parseCsvRow(line);
    if (!id?.trim()) return null;
    return { id: id.trim(), content: [title, description, reviews].filter(Boolean).join(' ').toLowerCase() };
  }).filter((e): e is CatalogueEntry => e !== null);
  return _catalogue;
}

let _enrichment: Map<string, EnrichmentEntry> | null = null;
function getEnrichment(): Map<string, EnrichmentEntry> {
  if (_enrichment) return _enrichment;
  _enrichment = new Map();
  try {
    const raw = readFileSync(join(DATA_DIR, 'paris-enrichment.csv'), 'utf-8');
    const rows = raw.split('\n').slice(1).filter(l => l.trim()).map(line => {
      const [id, firstTimerSeats, returningSeats, pdpConversion, l1Category, , tier] = parseCsvRow(line);
      if (!id?.trim()) return null;
      return {
        id: id.trim(),
        firstTimerSeats: parseFloat(firstTimerSeats) || 0,
        returningSeats: parseFloat(returningSeats) || 0,
        pdpConversion: parseFloat(pdpConversion) || 0,
        l1Category: (l1Category ?? '').trim().toLowerCase(),
        tier: (tier ?? '').trim().toLowerCase(),
        firstTimerPct: 0, returningPct: 0, conversionPct: 0,
      };
    }).filter((r): r is EnrichmentEntry => r !== null);
    const allFT = rows.map(r => r.firstTimerSeats);
    const allRet = rows.map(r => r.returningSeats);
    const allConv = rows.map(r => r.pdpConversion);
    for (const row of rows) {
      row.firstTimerPct = percentileRank(allFT, row.firstTimerSeats);
      row.returningPct  = percentileRank(allRet, row.returningSeats);
      row.conversionPct = percentileRank(allConv, row.pdpConversion);
      _enrichment.set(row.id, row);
    }
  } catch { /* enrichment optional */ }
  return _enrichment;
}

let _listings: Map<string, StaticListing> | null = null;
function getListings(): Map<string, StaticListing> {
  if (_listings) return _listings;
  _listings = new Map();
  try {
    const data = JSON.parse(readFileSync(join(DATA_DIR, 'paris-listings.json'), 'utf-8')) as Record<string, StaticListing>;
    for (const [id, listing] of Object.entries(data)) _listings.set(id, listing);
  } catch { /* fallback to empty */ }
  return _listings;
}

// ── Scoring ───────────────────────────────────────────────────────────────────

const SIGNAL_KEYWORDS: Record<string, string[]> = {
  highlights:  ['iconic', 'classic', 'must-see', 'landmark', 'eiffel', 'louvre', 'notre-dame', 'versailles', 'montmartre', 'seine', 'famous', 'top sights', 'best of'],
  cultural:    ['culture', 'cultural', 'history', 'art', 'museum', 'architecture', 'local', 'heritage', 'café', 'cafe', 'neighbourhood'],
  active:      ['bike', 'cycling', 'hike', 'walk', 'run', 'sport', 'outdoor', 'active', 'kayak', 'climb', 'yoga', 'fitness', 'exercise'],
  food:        ['food', 'cook', 'cooking', 'wine', 'tasting', 'bake', 'baking', 'pastry', 'cheese', 'market', 'cuisine', 'chef', 'sommelier', 'restaurant', 'culinary', 'gastronomy', 'chocolate'],
  social:      ['social', 'nightlife', 'bar', 'party', 'people', 'meet', 'local', 'speakeasy', 'cocktail', 'pub', 'mingle', 'group'],
  offbeat:     ['unusual', 'hidden', 'secret', 'weird', 'unique', 'offbeat', 'underground', 'quirky', 'alternative', 'unexpected', 'unconventional'],
  nature:      ['nature', 'park', 'garden', 'river', 'outdoor', 'scenic', 'green', 'forest', 'canal', 'seine'],
  history:     ['history', 'historical', 'historic', 'heritage', 'medieval', 'revolution', 'napoleon', 'ancient', 'monument', 'louvre', 'versailles'],
  creating:    ['photography', 'painting', 'art', 'craft', 'workshop', 'make', 'create', 'draw', 'sketch', 'film', 'cook', 'bake', 'atelier', 'perfume'],
  locals:      ['local', 'locals', 'neighbourhood', 'neighborhood', 'community', 'authentic', 'insider', 'resident', 'parisian'],
  wellness:    ['yoga', 'meditation', 'wellness', 'relax', 'mindful', 'breath', 'calm', 'retreat', 'spa', 'massage'],
  nightlife:   ['night', 'nightlife', 'bar', 'club', 'jazz', 'cabaret', 'cocktail', 'speakeasy', 'party', 'evening', 'après'],
  anniversary: ['romantic', 'couple', 'intimate', 'wine', 'sunset', 'private', 'special', 'romance', 'anniversary'],
  honeymoon:   ['romantic', 'couple', 'intimate', 'private', 'luxury', 'champagne', 'honeymoon'],
  birthday:    ['celebration', 'celebrate', 'party', 'fun', 'group', 'nightlife', 'birthday'],
  bach:        ['party', 'group', 'nightlife', 'bar', 'fun', 'celebrate', 'bachelorette', 'bachelor'],
  reunion:     ['group', 'family', 'together', 'shared', 'classic', 'iconic', 'reunion'],
};

const L1_TO_ACTIVITY: Record<string, string[]> = {
  'food and drink':      ['food'],
  'history and culture': ['cultural', 'history'],
  'art and design':      ['creating', 'cultural'],
  'nature and outdoors': ['active', 'nature'],
  'sports':              ['active'],
  'wellness':            ['wellness'],
  'social impact':       ['locals'],
  'nightlife':           ['nightlife', 'social'],
  'entertainment':       ['social'],
};

const BUDGET_CEILING: Record<string, number> = { budget: 50, mid: 100, luxury: Infinity };

function score(entry: CatalogueEntry, params: ExperiencesRequest, freetextKws: string[]): number {
  const enrichment = getEnrichment().get(entry.id);
  let kwScore = 0;
  const signals = [
    { key: params.energy ?? '', weight: 3 },
    ...(params.activities ?? []).map(a => ({ key: a, weight: 2 })),
    { key: params.occasion && params.occasion !== 'none' ? params.occasion : '', weight: 2 },
    { key: params.familiarity === 'first-time' ? 'first-time' : '', weight: 1 },
  ].filter(s => s.key !== '');

  for (const { key, weight } of signals) {
    const kws = SIGNAL_KEYWORDS[key] ?? [key];
    for (const kw of kws) { if (entry.content.includes(kw)) { kwScore += weight; break; } }
  }
  for (const kw of freetextKws) { if (entry.content.includes(kw)) kwScore += 4; }

  if (!enrichment) return kwScore;

  let familiarityBoost = 0;
  if (params.familiarity === 'first-time') familiarityBoost = enrichment.firstTimerPct * 4;
  else if (params.familiarity === 'frequent') familiarityBoost = enrichment.returningPct * 4;
  else familiarityBoost = ((enrichment.firstTimerPct + enrichment.returningPct) / 2) * 3;

  const conversionBoost = enrichment.conversionPct * 3;

  let categoryBoost = 0;
  if (params.activities?.length && enrichment.l1Category) {
    const mapped = L1_TO_ACTIVITY[enrichment.l1Category] ?? [];
    if (params.activities.some(a => mapped.includes(a))) categoryBoost = 2;
  }

  let tierBoost = 0;
  if (enrichment.tier.includes('tier 2') || enrichment.tier === 'tier2') {
    if (params.budget !== 'budget') tierBoost = 1;
  } else if (enrichment.tier.includes('tier 1') || enrichment.tier === 'tier1') {
    if (params.budget === 'luxury') tierBoost = 2;
  }

  return (Math.min(kwScore / 14, 1) * 5) + familiarityBoost + conversionBoost + categoryBoost + tierBoost;
}

// ── Handler ───────────────────────────────────────────────────────────────────

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const params = req.body as ExperiencesRequest;
  if (!params.location) return res.status(400).json({ error: '`location` is required' });

  const excluded = new Set(params.excludeIds ?? []);
  const freetextKws = params.freetext
    ? params.freetext.toLowerCase().split(/\s+/).filter(w => w.length > 3)
    : [];

  const ceiling = params.budget ? (BUDGET_CEILING[params.budget] ?? Infinity) : Infinity;
  const listings = getListings();

  // Score all non-excluded catalogue entries and keep top 50 for filtering
  const scored = getCatalogue()
    .filter(e => !excluded.has(e.id))
    .map(e => ({ id: e.id, score: score(e, params, freetextKws) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 50);

  // Try budget-filtered results first, then fall back to top-scored without budget constraint
  const withListing = scored
    .map(({ id, score: s }) => ({ listing: listings.get(id), score: s }))
    .filter((e): e is { listing: StaticListing; score: number } => !!e.listing);

  let results = withListing
    .filter(e => e.listing.price <= ceiling)
    .slice(0, 4)
    .map(e => e.listing);

  // If budget filter left nothing, return top scored regardless of price
  if (results.length === 0) {
    results = withListing.slice(0, 4).map(e => e.listing);
  }

  res.json({ location: params.location, count: results.length, experiences: results });
}
