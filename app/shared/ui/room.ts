// Why a page can't be a favorite, or a pin, of a space: the core's own rules (margin-core model/favorites.rs `add_favorite`,
// model/order.rs `add_pin`, which change nothing then), said ahead so that a drop and a menu can say so. Null: it can.
import type { State } from '../../../types/margin';
import { FAVORITES_CAP, favoriteScopeOf } from '../../../extension/shared/pinned-rules.ts';
import { normalizeUrl } from '../../../extension/shared/view.ts';

type AnyState = (Omit<Partial<State>, 'settings'> & { settings?: Partial<State['settings']> } & Record<string, any>) | null | undefined;

export function favoriteRefusal(state: AnyState, spaceId: string | null | undefined, url: string): string | null {
  const scope = favoriteScopeOf(state as State, spaceId ?? null);
  const there = (state?.favorites ?? []).filter((f) => (f.scope || 'global') === scope);
  const key = normalizeUrl(url);
  if (there.some((f) => normalizeUrl(f.url) === key)) return 'Already a Favorite';
  return there.length >= FAVORITES_CAP ? `Favorites Are Full (${FAVORITES_CAP})` : null;
}

export function pinRefusal(state: AnyState, spaceId: string | null | undefined, url: string): string | null {
  const key = normalizeUrl(url);
  return (state?.pins ?? []).some((p) => p.spaceId === spaceId && normalizeUrl(p.url) === key) ? 'Already Pinned' : null;
}
