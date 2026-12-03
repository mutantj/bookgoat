// Builds src/data/botwords.txt: the Friends bot's vocabulary, in sections from the most common words (SCOWL size 10)
// to the least (size 50), each headed "# <size>". A word sits in the most common size it appears in. The bot starts out
// knowing only the first section and learns the rest as it gets stronger (FRIENDS.bot in src/friends/tuning.ts).
import fs from 'node:fs';
import { BLOCKED } from './blocklist.mjs';

const SIZES = [10, 20, 35, 40, 50];
const enable = new Set(fs.readFileSync('src/data/enable1.txt', 'utf8').split(/\r?\n/));
const load = (n) => JSON.parse(fs.readFileSync(`node_modules/wordlist-english/english-words-${n}.json`, 'utf8'));
const seen = new Set();
const sections = SIZES.map((size) => {
  const words = load(size).filter((w) => /^[a-z]{3,}$/.test(w) && enable.has(w) && !BLOCKED.has(w) && !seen.has(w));
  for (const w of words) seen.add(w);
  return `# ${size}\n${[...new Set(words)].sort().join('\n')}`;
});
fs.writeFileSync('src/data/botwords.txt', sections.join('\n') + '\n');
console.log(seen.size, 'bot words:', sections.map((s) => s.split('\n').length - 1).join(' + '));
