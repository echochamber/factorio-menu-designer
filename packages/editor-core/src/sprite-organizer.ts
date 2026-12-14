// Organizes Factorio sprite paths into Factorio-like tabs and subgroups for the sprite picker.
import { abbreviateIconPath, fuzzyScoreAny } from './picker-utils.js';

export interface SpriteCatalogItem {
  name: string;
  abbrev: string;
  category: string;
  shortName: string;
  w: number;
  h: number;
  class: string;
  file?: string;
}

export interface SpriteTabDef {
  id: string;
  label: string;
  categories: readonly string[];
  /** Preferred Factorio sprite paths for the tab icon (first present in manifest wins). */
  tabIcons: readonly string[];
}

export interface SpriteSubgroup {
  id: string;
  label: string;
  iconSprite: string | null;
  items: SpriteCatalogItem[];
}

export const SPRITE_TABS: readonly SpriteTabDef[] = [
  {
    id: 'items',
    label: 'Items',
    categories: ['item'],
    tabIcons: ['item-group/intermediate-products', 'item/electronic-circuit', 'item/iron-plate'],
  },
  {
    id: 'fluids',
    label: 'Fluids',
    categories: ['fluid'],
    tabIcons: ['item-group/fluids', 'fluid/water', 'fluid/sulfuric-acid'],
  },
  {
    id: 'entities',
    label: 'Entities',
    categories: ['entity'],
    tabIcons: ['item-group/production', 'entity/assembling-machine-2', 'entity/assembling-machine-1'],
  },
  {
    id: 'recipes',
    label: 'Recipes',
    categories: ['recipe'],
    tabIcons: ['item-group/logistics', 'recipe/electronic-circuit'],
  },
  {
    id: 'signals',
    label: 'Signals',
    categories: ['virtual-signal'],
    tabIcons: ['item-group/signals', 'virtual-signal/signal-A', 'virtual-signal/signal-info'],
  },
  {
    id: 'technology',
    label: 'Tech',
    categories: ['technology'],
    tabIcons: ['item/automation-science-pack', 'technology/automation'],
  },
  {
    id: 'space-quality',
    label: 'Space',
    categories: ['quality', 'space-location'],
    tabIcons: ['item-group/space', 'space-location/nauvis', 'quality/legendary'],
  },
  {
    id: 'utility',
    label: 'UI',
    categories: ['utility'],
    tabIcons: ['utility/search', 'utility/close', 'item-group/other'],
  },
  {
    id: 'groups-tiles',
    label: 'Groups',
    categories: ['item-group', 'tile'],
    tabIcons: ['item-group/tiles', 'item-group/environment', 'item-group/logistics'],
  },
];

const QUALITY_ORDER = ['normal', 'uncommon', 'rare', 'epic', 'legendary', 'quality-unknown'];

const ITEM_LOGISTICS_RE =
  /(belt|splitter|loader|inserter|chest|pipe|pump|rail|train|locomotive|wagon|car|tank|spidertron|roboport|robot|combinator|electric-pole|substation|lamp|concrete|brick|landfill|soil|blueprint|planner|wire|speaker|display|selector|pump|storage-tank|cargo-wagon|fluid-wagon|gate)/;
const ITEM_PRODUCTION_RE =
  /(assembling|furnace|mining-drill|pumpjack|refinery|chemical-plant|centrifuge|foundry|electromagnetic-plant|biochamber|crusher|cryogenic|boiler|turbine|steam-engine|reactor|heat-exchanger|heat-pipe|solar-panel|accumulator|beacon|lab|biolab|module|lightning-rod|lightning-collector|heating-tower|agricultural-tower|recycler|captive)/;
const ITEM_SPACE_RE =
  /(space-platform|thruster|asteroid|cargo-bay|cargo-landing|rocket-silo|rocket-part|platform|foundation|promethium|metallic-asteroid|carbonic-asteroid|oxide-asteroid)/;
const ITEM_COMBAT_RE =
  /(ammo|magazine|shell|rocket|grenade|capsule|turret|gun|rifle|shotgun|flamethrower|armor|shield|laser|exoskeleton|wall|radar|mine|poison|slowdown|defender|distractor|destroyer|equipment|mech|pistol|missile|railgun|tesla|discharge|belt-immunity|night-vision|personal-roboport|battery-mk|fission-reactor-equipment|fusion-reactor-equipment|toolbelt)/;
const ITEM_INTERMEDIATE_RE =
  /(plate|ore|cable|circuit|processing-unit|gear|stick|bar|sulfur|battery|engine|fuel|science-pack|barrel|uranium|coal|stone|wood|carbon|tungsten|holmium|lithium|bioflux|nutrients|egg|jelly|yumako|spoilage|scrap|calcite|fluoroketone|superconductor|supercapacitor|quantum|ice|holmium|low-density|flying-robot-frame|explosives|electronic|plastic|copper|iron|steel)/;

const ENTITY_REMNANT_RE = /(-remnants|-explosion|-corpse|-scorchmark|-stump|-dying|-wreck)$/;
const ENTITY_ENV_RE =
  /(tree|rock|cliff|biter|spitter|worm|spawner|pentapod|wriggler|strafer|stomper|demolisher|fish|gleba|stromatolite|boompuff|jellystem|yumako|funneltrunk|slipstack|crude-oil|ore|coal|stone|calcite|tungsten-ore|uranium|lithium-brine|fluorine-vent|sulfuric-acid-geyser|scrap|crater|ashland)/;

const SIGNAL_SPECIAL_RE =
  /^signal-(everything|anything|each|check|deny|info|alert|dot|skull|damage|fuel|lightning|lock|unlock|ghost|trash-bin|clock|hourglass|battery|heart|star|thermometer|fire|radioactive|no-entry|map-marker|waypoint|input|output|science-pack)/;
const SIGNAL_COLOR_RE = /^signal-(red|green|blue|yellow|pink|cyan|white|grey|gray|black)$/;
const SIGNAL_ARROW_SHAPE_RE = /(arrow|shape-)/;

const UTILITY_CONTROL_RE =
  /(arrow|add|close|check|confirm|trash|refresh|reset|search|export|import|copy|paste|play|pause|expand|collapse|pin|rename|edit|set_|clear|cancel|back|forward|select|toggle|slider|dropdown|sort|filter|bookmark|change_recipe|deconstruct|upgrade)/;
const UTILITY_ALERT_RE =
  /(warning|danger|alert|error|info|questionmark|status|no_|missing|destroyed|not_enough|too_far|blocked|electricity_icon|fuel_icon|ammo_icon|recharge|low_)/;

export function splitSpritePath(name: string): { category: string; shortName: string } {
  const slash = name.indexOf('/');
  if (slash <= 0) return { category: 'sprite', shortName: name };
  return { category: name.slice(0, slash), shortName: name.slice(slash + 1) };
}

export function buildSpriteCatalog(
  icons: Readonly<Record<string, { class: string; file?: string; w: number; h: number }>>,
): SpriteCatalogItem[] {
  return Object.entries(icons)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, info]) => {
      const { category, shortName } = splitSpritePath(name);
      return {
        name,
        abbrev: abbreviateIconPath(name),
        category,
        shortName,
        w: info.w,
        h: info.h,
        class: info.class,
        file: info.file,
      };
    });
}

export function tabIdForSprite(spritePath: string | null | undefined): string {
  if (!spritePath) return SPRITE_TABS[0]!.id;
  const { category } = splitSpritePath(spritePath);
  for (const tab of SPRITE_TABS) {
    if (tab.categories.includes(category)) return tab.id;
  }
  return SPRITE_TABS[0]!.id;
}

export function availableSpriteTabs(catalog: readonly SpriteCatalogItem[]): {
  tab: SpriteTabDef;
  count: number;
  iconSprite: string | null;
}[] {
  const names = new Set(catalog.map((c) => c.name));
  const countsByCat = new Map<string, number>();
  for (const item of catalog) {
    countsByCat.set(item.category, (countsByCat.get(item.category) ?? 0) + 1);
  }

  const result: { tab: SpriteTabDef; count: number; iconSprite: string | null }[] = [];
  for (const tab of SPRITE_TABS) {
    let count = 0;
    for (const cat of tab.categories) count += countsByCat.get(cat) ?? 0;
    if (count === 0) continue;
    let iconSprite: string | null = null;
    for (const cand of tab.tabIcons) {
      if (names.has(cand)) {
        iconSprite = cand;
        break;
      }
    }
    if (!iconSprite) {
      iconSprite = catalog.find((c) => tab.categories.includes(c.category))?.name ?? null;
    }
    result.push({ tab, count, iconSprite });
  }
  return result;
}

function pickRepresentativeIcon(
  items: readonly SpriteCatalogItem[],
  preferred: readonly string[] | undefined,
  allNames: ReadonlySet<string>,
): string | null {
  if (preferred) {
    for (const cand of preferred) {
      if (allNames.has(cand)) return cand;
    }
  }
  return items[0]?.name ?? null;
}

function groupByBuckets(
  items: readonly SpriteCatalogItem[],
  bucketOrder: readonly { id: string; label: string; icons?: readonly string[] }[],
  classify: (item: SpriteCatalogItem) => string,
  allNames: ReadonlySet<string>,
): SpriteSubgroup[] {
  const buckets = new Map<string, SpriteCatalogItem[]>();
  for (const b of bucketOrder) buckets.set(b.id, []);
  for (const item of items) {
    const key = classify(item);
    const list = buckets.get(key);
    if (list) list.push(item);
    else buckets.get(bucketOrder[bucketOrder.length - 1]!.id)!.push(item);
  }
  return bucketOrder
    .map((b) => {
      const list = buckets.get(b.id)!;
      return {
        id: b.id,
        label: b.label,
        iconSprite: pickRepresentativeIcon(list, b.icons, allNames),
        items: list,
      };
    })
    .filter((g) => g.items.length > 0);
}

export function subgroupIdForSprite(
  catalog: readonly SpriteCatalogItem[],
  tabId: string,
  spritePath: string | null | undefined,
): string | null {
  const groups = groupSpritesForTab(catalog, tabId);
  if (!groups.length) return null;
  if (spritePath) {
    const match = groups.find((g) => g.items.some((i) => i.name === spritePath));
    if (match) return match.id;
  }
  return groups[0]!.id;
}

export function groupSpritesForTab(
  catalog: readonly SpriteCatalogItem[],
  tabId: string,
): SpriteSubgroup[] {
  const tab = SPRITE_TABS.find((t) => t.id === tabId) ?? SPRITE_TABS[0]!;
  const items = catalog.filter((c) => tab.categories.includes(c.category));
  if (!items.length) return [];
  const allNames = new Set(catalog.map((c) => c.name));

  if (tab.id === 'items') {
    return groupByBuckets(
      items,
      [
        { id: 'logistics', label: 'Logistics', icons: ['item-group/logistics', 'item/fast-transport-belt', 'item/transport-belt'] },
        { id: 'production', label: 'Production', icons: ['item-group/production', 'item/assembling-machine-2', 'item/productivity-module-3'] },
        { id: 'intermediates', label: 'Intermediates', icons: ['item-group/intermediate-products', 'item/electronic-circuit', 'item/iron-plate'] },
        { id: 'space', label: 'Space', icons: ['item-group/space', 'item/rocket-silo', 'item/space-platform-foundation'] },
        { id: 'combat', label: 'Combat', icons: ['item-group/combat', 'item/laser-turret', 'item/piercing-rounds-magazine'] },
        { id: 'other', label: 'Other items', icons: ['item-group/other'] },
      ],
      (item) => {
        const s = item.shortName;
        if (ITEM_SPACE_RE.test(s)) return 'space';
        if (ITEM_COMBAT_RE.test(s)) return 'combat';
        if (ITEM_PRODUCTION_RE.test(s)) return 'production';
        if (ITEM_LOGISTICS_RE.test(s)) return 'logistics';
        if (ITEM_INTERMEDIATE_RE.test(s)) return 'intermediates';
        return 'other';
      },
      allNames,
    );
  }

  if (tab.id === 'entities') {
    return groupByBuckets(
      items,
      [
        { id: 'logistics', label: 'Logistics', icons: ['item-group/logistics', 'entity/fast-transport-belt', 'entity/express-transport-belt'] },
        { id: 'production', label: 'Production', icons: ['item-group/production', 'entity/assembling-machine-2', 'entity/accumulator'] },
        { id: 'combat', label: 'Combat', icons: ['item-group/combat', 'entity/laser-turret', 'entity/gun-turret'] },
        { id: 'env', label: 'Environment', icons: ['item-group/environment', 'item-group/enemies', 'entity/iron-ore'] },
        { id: 'other', label: 'Other entities', icons: ['item-group/other'] },
        { id: 'remnants', label: 'Remnants & Explosions', icons: ['entity/big-explosion', 'entity/accumulator-remnants'] },
      ],
      (item) => {
        const s = item.shortName;
        if (ENTITY_REMNANT_RE.test(s)) return 'remnants';
        if (ITEM_PRODUCTION_RE.test(s)) return 'production';
        if (ITEM_LOGISTICS_RE.test(s)) return 'logistics';
        if (ITEM_COMBAT_RE.test(s)) return 'combat';
        if (ENTITY_ENV_RE.test(s)) return 'env';
        return 'other';
      },
      allNames,
    );
  }

  if (tab.id === 'recipes') {
    return groupByBuckets(
      items,
      [
        { id: 'intermediates', label: 'Intermediates', icons: ['item-group/intermediate-products', 'recipe/electronic-circuit'] },
        { id: 'machines', label: 'Machines', icons: ['item-group/production', 'recipe/assembling-machine-2'] },
        { id: 'combat', label: 'Combat & Space', icons: ['item-group/combat', 'item-group/space'] },
        { id: 'other', label: 'Other recipes', icons: ['item-group/other'] },
        { id: 'recycling', label: 'Recycling', icons: ['item/recycler'] },
      ],
      (item) => {
        const s = item.shortName;
        if (s.endsWith('-recycling')) return 'recycling';
        if (ITEM_SPACE_RE.test(s) || ITEM_COMBAT_RE.test(s)) return 'combat';
        if (ITEM_PRODUCTION_RE.test(s) || ITEM_LOGISTICS_RE.test(s)) return 'machines';
        if (ITEM_INTERMEDIATE_RE.test(s)) return 'intermediates';
        return 'other';
      },
      allNames,
    );
  }

  if (tab.id === 'signals') {
    return groupByBuckets(
      items,
      [
        { id: 'special', label: 'Special', icons: ['virtual-signal/signal-everything', 'virtual-signal/signal-info'] },
        { id: 'numbers', label: 'Numbers', icons: ['virtual-signal/signal-0', 'virtual-signal/signal-1'] },
        { id: 'letters', label: 'Letters', icons: ['virtual-signal/signal-A'] },
        { id: 'colors', label: 'Colors', icons: ['virtual-signal/signal-red', 'virtual-signal/signal-green'] },
        { id: 'shapes', label: 'Arrows & Shapes', icons: ['virtual-signal/right-arrow', 'virtual-signal/shape-circle'] },
        { id: 'other', label: 'Other signals', icons: ['item-group/signals'] },
      ],
      (item) => {
        const s = item.shortName;
        if (SIGNAL_SPECIAL_RE.test(s)) return 'special';
        if (/^signal-[0-9]$/.test(s)) return 'numbers';
        if (/^signal-[A-Za-z]$/.test(s)) return 'letters';
        if (SIGNAL_COLOR_RE.test(s)) return 'colors';
        if (SIGNAL_ARROW_SHAPE_RE.test(s)) return 'shapes';
        return 'other';
      },
      allNames,
    );
  }

  if (tab.id === 'space-quality') {
    const qualities = items
      .filter((i) => i.category === 'quality')
      .sort((a, b) => {
        const ia = QUALITY_ORDER.indexOf(a.shortName);
        const ib = QUALITY_ORDER.indexOf(b.shortName);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });
    const locs = items.filter((i) => i.category === 'space-location');
    const out: SpriteSubgroup[] = [];
    if (qualities.length) {
      out.push({
        id: 'quality',
        label: 'Quality',
        iconSprite: pickRepresentativeIcon(qualities, ['quality/legendary', 'quality/rare'], allNames),
        items: qualities,
      });
    }
    if (locs.length) {
      out.push({
        id: 'space-location',
        label: 'Space Locations',
        iconSprite: pickRepresentativeIcon(locs, ['space-location/nauvis', 'item-group/space'], allNames),
        items: locs,
      });
    }
    return out;
  }

  if (tab.id === 'utility') {
    return groupByBuckets(
      items,
      [
        { id: 'controls', label: 'Controls', icons: ['utility/search', 'utility/close', 'utility/add'] },
        { id: 'alerts', label: 'Alerts', icons: ['utility/warning_icon', 'utility/danger_icon', 'utility/alert_arrow'] },
        { id: 'modifiers', label: 'Modifiers', icons: ['utility/ammo_damage_modifier_icon'] },
        { id: 'other', label: 'Other utility', icons: ['item-group/other'] },
      ],
      (item) => {
        const s = item.shortName;
        if (s.includes('_modifier_')) return 'modifiers';
        if (UTILITY_ALERT_RE.test(s)) return 'alerts';
        if (UTILITY_CONTROL_RE.test(s)) return 'controls';
        return 'other';
      },
      allNames,
    );
  }

  if (tab.id === 'groups-tiles') {
    return groupByBuckets(
      items,
      [
        { id: 'item-group', label: 'Item Groups', icons: ['item-group/logistics'] },
        { id: 'tile', label: 'Tiles', icons: ['item-group/tiles'] },
      ],
      (item) => item.category,
      allNames,
    );
  }

  return [
    {
      id: tab.id,
      label: tab.label,
      iconSprite: pickRepresentativeIcon(items, tab.tabIcons, allNames),
      items: [...items],
    },
  ];
}

export function searchSpriteCatalog(
  catalog: readonly SpriteCatalogItem[],
  query: string,
): SpriteCatalogItem[] {
  const trimmed = query.trim();
  if (!trimmed) return [...catalog];
  const scored: { item: SpriteCatalogItem; score: number }[] = [];
  for (const item of catalog) {
    const score = fuzzyScoreAny(trimmed, [item.abbrev, item.name, item.shortName]);
    if (score === null) continue;
    scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score || (a.item.name < b.item.name ? -1 : 1));
  return scored.map((s) => s.item);
}
