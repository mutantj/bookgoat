// Feature flags: switch a feature off without removing its code. Defaults and env vars are in
// vite.config.ts; a feature that's off is left out of the build entirely.
declare const __FEATURE_ADVENTURE__: boolean;
declare const __FEATURE_FRIENDS__: boolean;
declare const __FEATURE_CREATOR__: boolean;

export const FEATURES = {
  /** Adventure mode (preview): Rapunzel battles enemies on a 4×4 board. */
  adventure: __FEATURE_ADVENTURE__,
  /** Friends mode (preview): two players take turns on one shared board. Off until it's ready (docs/FRIENDS.md). */
  friends: __FEATURE_FRIENDS__,
  /** Goat creator: pick your goat's horns, eyes, mouth, ears, hair, fur and an extra, and name her. Off until the parts are drawn. */
  creator: __FEATURE_CREATOR__,
};
