import { useEffect, useState } from 'react';

/** True on a phone-width window; follows the window as it is resized. */
export function useNarrow(query = '(max-width: 820px)'): boolean {
  const [narrow, set] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query),
      update = () => set(media.matches);
    media.addEventListener('change', update);
    update();
    return () => media.removeEventListener('change', update);
  }, [query]);
  return narrow;
}
