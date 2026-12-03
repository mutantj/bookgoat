// The goat creator's parts. Each slot is a folder in art/goat/ (horns/, eyes/, …), and each SVG in it is one choice: its
// file name is the id, and data-label on its <svg> is the name players see. A part draws into one or more layers with
// <g data-layer="…">, and buildGoatSvg stacks every layer of every chosen part in LAYERS order on top of art/goat/base.svg.
// Drop a new SVG in a folder and it shows up in the creator.
import baseSvg from '../../art/goat/base.svg?raw';

/** Back to front. A part's groups go in at their layer, so a braid can hang behind the head while its fringe sits on top. */
export const LAYERS = ['behind', 'neck', 'horns', 'ears', 'head', 'fringe', 'eyes', 'muzzle', 'mouth', 'face', 'hat', 'sweat'] as const;

export const SLOTS = ['horns', 'eyes', 'mouth', 'ears', 'hair', 'accessory'] as const;
export type Slot = (typeof SLOTS)[number];

/** Rapunzel's parts: the starting look, and what a missing or unknown part falls back to. */
export const DEFAULT_PARTS: Record<Slot, string> = { horns: 'curled', eyes: 'bright', mouth: 'smile', ears: 'floppy', hair: 'braid', accessory: 'none' };

/**
 * Fur colours. Shapes in the art carry classes that pick up these colours: fur (head fill), fur-shade (ears, eyelids),
 * fur-line (outlines), muzzle and muzzle-line, and chin. Cream is Rapunzel's, and matches the colours drawn in the files.
 */
export const FUR = [
  { id: 'cream', label: 'Cream', fur: '#f6f1e8', shade: '#efe7da', line: '#b9ad98', muzzle: '#ebdfcd', muzzleLine: '#c4b49b', chin: '#e9dfcd' },
  { id: 'tan', label: 'Tan', fur: '#e8c99a', shade: '#dcb882', line: '#a5804f', muzzle: '#f3e2c6', muzzleLine: '#c4a477', chin: '#efdcbc' },
  { id: 'brown', label: 'Brown', fur: '#a8754a', shade: '#956540', line: '#6a4527', muzzle: '#e6cba8', muzzleLine: '#a98457', chin: '#d8b78f' },
  { id: 'grey', label: 'Grey', fur: '#c9c7c2', shade: '#b9b6b0', line: '#85827b', muzzle: '#e7e4de', muzzleLine: '#a9a59d', chin: '#dedad3' },
  { id: 'charcoal', label: 'Charcoal', fur: '#5d5a57', shade: '#4f4c49', line: '#33312f', muzzle: '#a9a39b', muzzleLine: '#77726b', chin: '#97918a' },
  { id: 'black', label: 'Black', fur: '#2f2c2b', shade: '#262322', line: '#141211', muzzle: '#8a817a', muzzleLine: '#5a534e', chin: '#756d67' },
] as const;
export type FurId = (typeof FUR)[number]['id'];
export const DEFAULT_FUR: FurId = 'cream';

/** Which colour each class sets, and on which attribute. */
const FUR_CLASSES: Record<string, [attr: 'fill' | 'stroke', key: Exclude<keyof (typeof FUR)[number], 'id' | 'label'>]> = {
  fur: ['fill', 'fur'],
  'fur-shade': ['fill', 'shade'],
  'fur-line': ['stroke', 'line'],
  muzzle: ['fill', 'muzzle'],
  'muzzle-line': ['stroke', 'muzzleLine'],
  chin: ['fill', 'chin'],
};

/** Drop the XML declaration and comments so the file can be inlined into the page. */
const clean = (svg: string) => svg.replace(/<\?xml[^>]*\?>|<!--[\s\S]*?-->/g, '').trim();

/**
 * The <g data-layer="…"> groups of a part file (any <defs> go in too), found by counting nested <g> tags. They can sit
 * inside other groups, such as an Inkscape layer; a data-layer group inside another one stays part of it.
 */
export function layersOf(svg: string): { layer: string; markup: string }[] {
  const out: { layer: string; markup: string }[] = [];
  const body = svg.replace(/^[\s\S]*?<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  for (const defs of body.match(/<defs\b[\s\S]*?<\/defs>/g) ?? []) out.push({ layer: 'defs', markup: defs });
  const tag = /<g\b[^>]*?(\/?)>|<\/g>/g;
  let depth = 0;
  let openAt = -1; // depth of the data-layer group being collected, or -1
  let start = 0;
  let layer = '';
  for (let m; (m = tag.exec(body)); ) {
    if (m[0].startsWith('</')) {
      if (--depth === openAt) {
        out.push({ layer, markup: body.slice(start, m.index + m[0].length) });
        openAt = -1;
      }
    } else if (!m[1]) {
      const named = openAt < 0 && /\bdata-layer="([^"]+)"/.exec(m[0]);
      if (named) {
        openAt = depth;
        start = m.index;
        layer = named[1];
      }
      depth++;
    }
  }
  return out;
}

export type Part = { id: string; label: string; layers: { layer: string; markup: string }[] };

const files = import.meta.glob<string>('../../art/goat/*/*.svg', { query: '?raw', import: 'default', eager: true });

/** Every slot's parts: Rapunzel's first, then the others in file-name order with "none" last. */
export const PARTS = Object.fromEntries(
  SLOTS.map((slot) => {
    const parts: Part[] = Object.entries(files)
      .filter(([path]) => path.split('/').at(-2) === slot)
      .map(([path, raw]) => {
        const svg = clean(raw);
        const id = path.split('/').at(-1)!.replace(/\.svg$/, '');
        return { id, label: /<svg\b[^>]*\bdata-label="([^"]+)"/.exec(svg)?.[1] ?? id, layers: layersOf(svg) };
      });
    const rank = (p: Part) => (p.id === DEFAULT_PARTS[slot] ? 0 : p.id === 'none' ? 2 : 1);
    parts.sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
    return [slot, parts];
  }),
) as Record<Slot, Part[]>;

const BASE = clean(baseSvg);
const BASE_OPEN = /<svg\b[^>]*>/.exec(BASE)![0].replace(/\s*data-label="[^"]*"/, '');
const BASE_LAYERS = layersOf(BASE);

export type Parts = Record<Slot, string> & { fur: string };

/** Set each fur-coloured shape's fill or stroke to the chosen fur. */
function paint(svg: string, furId: string): string {
  const fur = FUR.find((f) => f.id === furId) ?? FUR[0];
  return svg.replace(/<[a-z]+\b[^>]*\bclass="([^"]*)"[^>]*>/g, (tag, classes: string) => {
    for (const c of classes.split(/\s+/)) {
      const set = FUR_CLASSES[c];
      if (set) tag = tag.replace(new RegExp(`\\b${set[0]}="[^"]*"`), `${set[0]}="${fur[set[1]]}"`);
    }
    return tag;
  });
}

/** The whole goat as one <svg>, with the chosen parts stacked in layer order. */
export function buildGoatSvg(look: Parts, label = 'Rapunzel the goat'): string {
  const groups = [...BASE_LAYERS];
  for (const slot of SLOTS) {
    const part = PARTS[slot].find((p) => p.id === look[slot]) ?? PARTS[slot].find((p) => p.id === DEFAULT_PARTS[slot]);
    if (part) groups.push(...part.layers);
  }
  const order = (layer: string) => (layer === 'defs' ? -1 : LAYERS.indexOf(layer as (typeof LAYERS)[number]));
  // A stable sort keeps the base before the slots, and the slots in SLOTS order, within one layer.
  groups.sort((a, b) => order(a.layer) - order(b.layer));
  const open = BASE_OPEN.replace(/>$/, ` role="img" aria-label="${label.replace(/[&"<]/g, '')}">`);
  return paint(`${open}<g stroke-linejoin="round">${groups.map((g) => g.markup).join('')}</g></svg>`, look.fur);
}
