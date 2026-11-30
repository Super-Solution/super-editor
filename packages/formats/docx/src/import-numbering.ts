// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { attribute, childElements, firstChild, type XmlElement } from '@supersolutions/super-editor-opc';

/** The number formats Word writes that this importer can reproduce as text. Anything else is counted as decimal and reported. */
const CHINESE = '〇一二三四五六七八九', LEGAL = '零壹貳參肆伍陸柒捌玖', STEMS = '甲乙丙丁戊己庚辛壬癸', BRANCHES = '子丑寅卯辰巳午未申酉戌亥';

/** 1 to 9999 as Chinese counting: 一, 十, 十一, 二十, 一百零一, 一千二百三十四. `digits` and `units` choose the plain (一十百千) or the legal (壹拾佰仟) set. */
function counting(value: number, digits: string, units: readonly [string, string, string]): string {
  if (value <= 0 || value >= 10_000) return String(value);
  const parts: string[] = [], places = [1000, 100, 10, 1], names = [units[2], units[1], units[0], ''];
  let zero = false, started = false;
  places.forEach((place, index) => {
    const digit = Math.floor(value / place) % 10;
    if (digit === 0) { if (started) zero = true; return; }
    if (zero) { parts.push('零'); zero = false; }
    // 10 to 19 are 十, 十一 in plain counting (no 一 before 十 at the start), but 拾壹 / 壹拾 stay explicit in the legal set.
    if (!(place === 10 && digit === 1 && !started && digits[1] === '一')) parts.push(digits[digit]!);
    parts.push(names[index]!);
    started = true;
  });
  return parts.join('');
}
const digitString = (value: number, digits: string): string => String(value).split('').map(char => digits[Number(char)]!).join('');
const alphabet = (value: number, upper: boolean): string => {
  let out = '', rest = value;
  while (rest > 0) { rest--; out = String.fromCharCode((upper ? 65 : 97) + (rest % 26)) + out; rest = Math.floor(rest / 26); }
  return out;
};
const roman = (value: number, upper: boolean): string => {
  if (value <= 0 || value >= 4000) return String(value);
  const table: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '', rest = value;
  for (const [size, text] of table) while (rest >= size) { out += text; rest -= size; }
  return upper ? out : out.toLowerCase();
};
const cycle = (value: number, set: string): string => set[(value - 1) % set.length]!;

/** `known` is false when the format is not one this importer can write, in which case decimal digits are used and the caller reports it. */
export function formatCounter(format: string, value: number): { text: string; known: boolean } {
  switch (format) {
    case 'decimal': return { text: String(value), known: true };
    case 'decimalZero': return { text: String(value).padStart(2, '0'), known: true };
    case 'upperRoman': return { text: roman(value, true), known: true };
    case 'lowerRoman': return { text: roman(value, false), known: true };
    case 'upperLetter': return { text: alphabet(value, true), known: true };
    case 'lowerLetter': return { text: alphabet(value, false), known: true };
    case 'chineseCounting': case 'chineseCountingThousand': case 'taiwaneseCounting': case 'taiwaneseCountingThousand': case 'japaneseCounting': case 'koreanCounting':
      return { text: counting(value, CHINESE, ['十', '百', '千']), known: true };
    case 'taiwaneseDigital': case 'ideographDigital': case 'japaneseDigitalTenThousand': case 'chineseDigital': return { text: digitString(value, CHINESE), known: true };
    case 'chineseLegalSimplified': case 'ideographLegalTraditional': return { text: counting(value, LEGAL, ['拾', '佰', '仟']), known: true };
    case 'ideographTraditional': return { text: cycle(value, STEMS), known: true };
    case 'ideographZodiac': case 'ideographZodiacTraditional': return { text: cycle(value, BRANCHES), known: true };
    case 'decimalFullWidth': case 'decimalFullWidth2': return { text: String(value).replace(/[0-9]/g, char => String.fromCharCode(char.charCodeAt(0) + 0xfee0)), known: true };
    case 'decimalEnclosedCircle': case 'decimalEnclosedCircleChinese': return { text: value >= 1 && value <= 20 ? String.fromCodePoint(0x2460 + value - 1) : value >= 21 && value <= 35 ? String.fromCodePoint(0x3251 + value - 21) : `(${value})`, known: true };
    case 'decimalEnclosedParen': return { text: value >= 1 && value <= 20 ? String.fromCodePoint(0x2474 + value - 1) : `(${value})`, known: true };
    case 'decimalEnclosedFullstop': return { text: value >= 1 && value <= 20 ? String.fromCodePoint(0x2488 + value - 1) : `${value}.`, known: true };
    case 'none': return { text: '', known: true };
    default: return { text: String(value), known: false };
  }
}

export type NumberLevel = { format: string; text: string; start: number; suffix: 'tab' | 'space' | 'nothing'; styleId?: string; restart?: number };
export type NumberDefinitions = {
  /** The level definition of a numbering instance (`numId`) at `ilvl`, with overrides applied. */
  level(numId: string, ilvl: number): NumberLevel | undefined;
  /** The abstract numbering an instance points to. Instances of one abstract numbering share their counters. */
  family(numId: string): string | undefined;
  /** The level a paragraph style is linked to (`w:pStyle` in the level), for styles that carry numbering without naming a level. */
  levelOfStyle(numId: string, styleId: string): number | undefined;
  /** Whether the instance exists. */
  has(numId: string): boolean;
  /** A start-over the instance asks for at a level (`w:startOverride`). */
  override(numId: string, ilvl: number): number | undefined;
};

const intValue = (element: XmlElement | undefined, fallback: number): number => { const value = element ? Number.parseInt(attribute(element, 'val') ?? '', 10) : Number.NaN; return Number.isFinite(value) ? value : fallback; };

function readLevel(lvl: XmlElement): NumberLevel {
  const val = (name: string): string | undefined => { const child = firstChild(lvl, name); return child ? attribute(child, 'val') : undefined; };
  const suffix = val('suff'), styleId = val('pStyle'), restart = firstChild(lvl, 'lvlRestart');
  return {
    format: val('numFmt') ?? 'decimal', text: val('lvlText') ?? '', start: intValue(firstChild(lvl, 'start'), 1),
    suffix: suffix === 'space' ? 'space' : suffix === 'nothing' ? 'nothing' : 'tab',
    ...(styleId !== undefined ? { styleId } : {}), ...(restart ? { restart: intValue(restart, 0) } : {}),
  };
}

/** Reads `numbering.xml`. Missing or empty gives definitions that know no numbering. */
export function readNumbering(root: XmlElement | undefined): NumberDefinitions {
  const abstracts = new Map<string, Map<number, NumberLevel>>(), instances = new Map<string, { abstractId: string; levels: Map<number, NumberLevel>; starts: Map<number, number> }>();
  if (root) {
    for (const abstract of childElements(root, 'abstractNum')) {
      const id = attribute(abstract, 'abstractNumId');
      if (id === undefined) continue;
      const levels = new Map<number, NumberLevel>();
      for (const lvl of childElements(abstract, 'lvl')) levels.set(Number.parseInt(attribute(lvl, 'ilvl') ?? '0', 10), readLevel(lvl));
      abstracts.set(id, levels);
    }
    for (const num of childElements(root, 'num')) {
      const id = attribute(num, 'numId'), abstractId = attribute(firstChild(num, 'abstractNumId') ?? num, 'val');
      if (id === undefined || abstractId === undefined) continue;
      const levels = new Map<number, NumberLevel>(), starts = new Map<number, number>();
      for (const override of childElements(num, 'lvlOverride')) {
        const ilvl = Number.parseInt(attribute(override, 'ilvl') ?? '0', 10), lvl = firstChild(override, 'lvl'), start = firstChild(override, 'startOverride');
        if (lvl) levels.set(ilvl, readLevel(lvl));
        if (start) starts.set(ilvl, intValue(start, 1));
      }
      instances.set(id, { abstractId, levels, starts });
    }
  }
  return {
    has: numId => instances.has(numId),
    family: numId => instances.get(numId)?.abstractId,
    level: (numId, ilvl) => { const instance = instances.get(numId); return instance?.levels.get(ilvl) ?? (instance ? abstracts.get(instance.abstractId)?.get(ilvl) : undefined); },
    levelOfStyle: (numId, styleId) => { const instance = instances.get(numId); if (!instance) return undefined; for (const [ilvl, level] of abstracts.get(instance.abstractId) ?? []) if (level.styleId === styleId) return ilvl; return undefined; },
    override: (numId, ilvl) => instances.get(numId)?.starts.get(ilvl),
  };
}

export type Label = { text: string; /** The format of the level, or `bullet`. */ format: string; level: number; numId: string; family: string; counter: number; plain: boolean; approximated: boolean; bullet: boolean };

/**
 * Counts numbered paragraphs the way Word does: instances of one abstract numbering share counters, a deeper level starts over when a
 * shallower one is used, and a start-over applies the first time its instance is used. `label` returns what Word would show, as text.
 */
export function createNumberer(definitions: NumberDefinitions): { label(numId: string, ilvl: number): Label | undefined } {
  const counters = new Map<string, number[]>(), started = new Set<string>();
  return {
    label(numId, ilvl) {
      const level = definitions.level(numId, ilvl), family = definitions.family(numId);
      if (!level || family === undefined) return undefined;
      const counter = counters.get(family) ?? [];
      counters.set(family, counter);
      for (let deeper = 0; deeper <= 8; deeper++) {
        const key = `${numId}:${deeper}`;
        if (!started.has(key)) { started.add(key); const override = definitions.override(numId, deeper); if (override !== undefined) counter[deeper] = override - 1; }
      }
      const bullet = level.format === 'bullet';
      if (!bullet) {
        counter[ilvl] = (counter[ilvl] ?? (definitions.level(numId, ilvl)?.start ?? 1) - 1) + 1;
        for (let deeper = ilvl + 1; deeper <= 8; deeper++) { const restart = definitions.level(numId, deeper)?.restart; if (restart === undefined || (restart !== 0 && ilvl <= restart - 1)) delete counter[deeper]; }
      }
      let approximated = !formatCounter(level.format, 1).known && !bullet;
      const value = (target: number): string => {
        const targetLevel = definitions.level(numId, target);
        const current = counter[target] ?? targetLevel?.start ?? 1;
        const formatted = formatCounter(targetLevel?.format ?? 'decimal', current);
        if (!formatted.known) approximated = true;
        return formatted.text;
      };
      const raw = level.text.replace(/%([1-9])/g, (_match, digit: string) => value(Number(digit) - 1));
      const gap = level.suffix === 'nothing' ? '' : ' ';
      const text = bullet ? '• ' : raw === '' ? '' : `${raw}${gap}`;
      const plain = !bullet && level.format === 'decimal' && (level.text === `%${ilvl + 1}.` || level.text === `%${ilvl + 1}`) && level.start === 1;
      return { text, format: bullet ? 'bullet' : level.format, level: ilvl, numId, family, counter: bullet ? 0 : counter[ilvl]!, plain, approximated, bullet };
    },
  };
}
