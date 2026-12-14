// Branded ids: a style's name, the game's version and a file's hash are strings that must not be mixed up.
import { z } from 'zod';

export const StyleName = z.string().min(1).brand<'StyleName'>();
export type StyleName = z.infer<typeof StyleName>;

/** As base/info.json gives it: `2.1.25`. */
export const GameVersion = z.string().regex(/^\d+\.\d+\.\d+$/).brand<'GameVersion'>();
export type GameVersion = z.infer<typeof GameVersion>;

export const Sha256 = z.string().regex(/^[0-9a-f]{64}$/).brand<'Sha256'>();
export type Sha256 = z.infer<typeof Sha256>;

/** A file as the game names it: `__core__/graphics/gui-new.png`. */
export const GamePath = z.string().regex(/^__[a-z0-9_-]+__\//).brand<'GamePath'>();
export type GamePath = z.infer<typeof GamePath>;
