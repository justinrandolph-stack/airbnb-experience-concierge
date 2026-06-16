import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import posthog from 'posthog-js';
import ConciergeChat from './ConciergeChat';

posthog.init('phc_zWKmzLcDPmE6CpGJf9VdNTkkqHCCeJy5LoLJA3ZLiUCG', {
  api_host: 'https://us.i.posthog.com',
  person_profiles: 'identified_only',
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConciergeChat />
  </StrictMode>
);
