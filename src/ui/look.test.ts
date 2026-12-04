import { describe, expect, it } from 'vitest';
import { FUR, LAYERS, PARTS, SLOTS, buildGoatSvg, layersOf } from './goatParts';
import { DEFAULT_LOOK, NAME_MAX, cleanLook, cleanName, voiceRate } from './look';

/** How many elements carry this class. */
const count = (svg: string, cls: string) => [...svg.matchAll(/\bclass="([^"]*)"/g)].filter((m) => m[1].split(/\s+/).includes(cls)).length;

describe('goat parts', () => {
  it('has Rapunzel as the first choice in every slot', () => {
    for (const slot of SLOTS) expect(PARTS[slot][0].id, slot).toBe(DEFAULT_LOOK[slot]);
  });

  it('only draws into layers the game knows about', () => {
    for (const slot of SLOTS)
      for (const part of PARTS[slot]) for (const g of part.layers) expect([...LAYERS, 'defs'], `${slot}/${part.id}`).toContain(g.layer);
  });

  // The animations in style.css and the tile flight into the mouth look for these classes.
  it('keeps every animated piece, whatever the parts', () => {
    const looks = [DEFAULT_LOOK, ...SLOTS.flatMap((slot) => PARTS[slot].map((p) => ({ ...DEFAULT_LOOK, [slot]: p.id })))];
    for (const fur of FUR) looks.push({ ...DEFAULT_LOOK, fur: fur.id });
    for (const look of looks) {
      const svg = buildGoatSvg(look);
      const which = JSON.stringify(look);
      expect(count(svg, 'jaw'), which).toBe(1);
      expect(count(svg, 'mouth'), which).toBe(1);
      expect(count(svg, 'pupil'), which).toBe(2);
      expect(count(svg, 'lid'), which).toBe(2);
      expect(count(svg, 'ear-l'), which).toBe(1);
      expect(count(svg, 'sweat'), which).toBe(1);
      expect(svg.match(/<g\b/g)?.length, which).toBe(svg.match(/<\/g>/g)?.length);
    }
  });

  it('colours the fur', () => {
    const black = FUR.find((f) => f.id === 'black')!;
    const svg = buildGoatSvg({ ...DEFAULT_LOOK, fur: 'black' });
    expect(svg).toContain(`fill="${black.fur}"`);
    expect(svg).not.toContain('fill="#f6f1e8"');
  });

  it('finds layer groups inside other groups, as Inkscape saves them', () => {
    const svg = '<svg viewBox="0 0 124 116"><g id="layer1"><g data-layer="hat"><g class="x"><path/></g></g><path/></g><g data-layer="face"><g data-layer="eyes"/></g></svg>';
    expect(layersOf(svg)).toEqual([
      { layer: 'hat', markup: '<g data-layer="hat"><g class="x"><path/></g></g>' },
      { layer: 'face', markup: '<g data-layer="face"><g data-layer="eyes"/></g>' },
    ]);
  });

  it('stacks the braid behind the head and the fringe in front', () => {
    const svg = buildGoatSvg(DEFAULT_LOOK);
    const head = svg.indexOf('M60 29 C 83 29');
    expect(svg.indexOf('cx="60.0" cy="31.0"')).toBeLessThan(head);
    expect(svg.indexOf('M44 38 C 50 24')).toBeGreaterThan(head);
  });
});

describe('saved look', () => {
  it('puts unknown or missing parts back to Rapunzel’s', () => {
    expect(cleanLook(null)).toEqual(DEFAULT_LOOK);
    expect(cleanLook({ horns: 'antlers', eyes: 42, fur: 'plaid' })).toEqual(DEFAULT_LOOK);
    const other = PARTS.horns.find((p) => p.id !== DEFAULT_LOOK.horns)!.id;
    expect(cleanLook({ horns: other, fur: 'black' })).toEqual({ ...DEFAULT_LOOK, horns: other, fur: 'black' });
  });

  it('keeps a known voice, and gives Rapunzel’s to anything else', () => {
    expect(cleanLook({ voice: 'low' }).voice).toBe('low');
    expect(cleanLook({ voice: 'squeaky' }).voice).toBe('normal');
    expect(cleanLook({}).voice).toBe('normal'); // looks saved before voices
    expect(voiceRate('high')).toBeGreaterThan(1);
    expect(voiceRate('normal')).toBe(1);
    expect(voiceRate('low')).toBeLessThan(1);
    expect(voiceRate(undefined)).toBe(1);
  });

  it('tidies the name', () => {
    expect(cleanName('  Billy   Goat ')).toBe('Billy Goat');
    expect(cleanName('Supercalifragilistic')).toHaveLength(NAME_MAX);
    expect(cleanName('   ')).toBe('Rapunzel');
    expect(cleanName(undefined)).toBe('Rapunzel');
  });
});
