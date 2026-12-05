// Токенизация и числа на русском языке: «восемьдесят две тысячи долларов»,
// «82 000 $», «85к», «полтора миллиона сом».

import type { Currency } from '../types';

export interface Token {
  text: string; // нормализованный (нижний регистр, ё→е)
  raw: string;
  start: number;
  end: number;
}

/** Нижний регистр и ё→е без изменения длины строки — индексы совпадают с оригиналом. */
export function normKeepLength(s: string): string {
  return s.toLowerCase().replace(/ё/g, 'е');
}

export function tokenize(src: string): Token[] {
  const n = normKeepLength(src);
  const re = /\d+(?:[.,]\d+)?|[a-zа-я]+|\$/g;
  const out: Token[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(n))) {
    out.push({ text: m[0], raw: src.slice(m.index, m.index + m[0].length), start: m.index, end: m.index + m[0].length });
  }
  return out;
}

const NUM_WORDS: Record<string, number> = {};
function add(v: number, ...forms: string[]) {
  for (const f of forms) NUM_WORDS[f] = v;
}
add(1, 'один', 'одна', 'одно', 'одну', 'одного', 'одной');
add(2, 'два', 'две', 'двух', 'двум');
add(3, 'три', 'трех', 'трем');
add(4, 'четыре', 'четырех', 'четырем');
add(5, 'пять', 'пяти');
add(6, 'шесть', 'шести');
add(7, 'семь', 'семи');
add(8, 'восемь', 'восьми');
add(9, 'девять', 'девяти');
add(10, 'десять', 'десяти');
add(11, 'одиннадцать', 'одиннадцати');
add(12, 'двенадцать', 'двенадцати');
add(13, 'тринадцать', 'тринадцати');
add(14, 'четырнадцать', 'четырнадцати');
add(15, 'пятнадцать', 'пятнадцати');
add(16, 'шестнадцать', 'шестнадцати');
add(17, 'семнадцать', 'семнадцати');
add(18, 'восемнадцать', 'восемнадцати');
add(19, 'девятнадцать', 'девятнадцати');
add(20, 'двадцать', 'двадцати');
add(30, 'тридцать', 'тридцати');
add(40, 'сорок', 'сорока');
add(50, 'пятьдесят', 'пятидесяти');
add(60, 'шестьдесят', 'шестидесяти');
add(70, 'семьдесят', 'семидесяти');
add(80, 'восемьдесят', 'восьмидесяти');
add(90, 'девяносто', 'девяноста');
add(100, 'сто', 'ста');
add(200, 'двести', 'двухсот');
add(300, 'триста', 'трехсот');
add(400, 'четыреста', 'четырехсот');
add(500, 'пятьсот', 'пятисот');
add(600, 'шестьсот', 'шестисот');
add(700, 'семьсот', 'семисот');
add(800, 'восемьсот', 'восьмисот');
add(900, 'девятьсот', 'девятисот');
add(1.5, 'полтора', 'полторы');

export function numberWord(w: string): number | undefined {
  return NUM_WORDS[w];
}

const MULT: Record<string, number> = {
  тысяча: 1e3, тысячи: 1e3, тысяч: 1e3, тысячу: 1e3, тыс: 1e3, тысячах: 1e3, к: 1e3, k: 1e3, косарей: 1e3,
  миллион: 1e6, миллиона: 1e6, миллионов: 1e6, млн: 1e6, лям: 1e6, ляма: 1e6, лямов: 1e6,
};

const CUR: Record<string, Currency> = {
  $: 'USD', доллар: 'USD', доллара: 'USD', долларов: 'USD', долл: 'USD', баксов: 'USD', бакса: 'USD', бакс: 'USD', usd: 'USD', долларах: 'USD',
  сом: 'KGS', сомов: 'KGS', сома: 'KGS', сомах: 'KGS', kgs: 'KGS', сомы: 'KGS',
};

export interface Amount {
  value: number;
  currency?: Currency;
  hasMultiplier: boolean;
  start: number; // позиция в исходном тексте
  end: number;
  tokenIndex: number; // индекс первого токена
  tokenEnd: number; // индекс после последнего токена
  isMoney: boolean;
}

/** Находит все числа и суммы в тексте. */
export function findAmounts(tokens: Token[]): Amount[] {
  const res: Amount[] = [];
  let i = 0;
  while (i < tokens.length) {
    const startIdx = i;
    let currency: Currency | undefined;
    if (tokens[i].text === '$' && i + 1 < tokens.length && /^\d/.test(tokens[i + 1].text)) {
      currency = 'USD';
      i++;
    }
    const t = tokens[i];
    const isDigit = /^\d/.test(t.text);
    const isWord = numberWord(t.text) !== undefined;
    const isMultStart = MULT[t.text] !== undefined && t.text !== 'к' && t.text !== 'k' && t.text !== 'тыс';
    if (!isDigit && !isWord && !isMultStart) {
      i = startIdx + 1;
      continue;
    }
    let total = 0;
    let group = 0;
    let last = Infinity;
    let hasMult = false;
    let j = i;
    // цифры: «82», «82 000», «82,5»
    if (isDigit) {
      group = Number(t.text.replace(',', '.'));
      j++;
      while (j < tokens.length && /^\d{3}$/.test(tokens[j].text) && tokens[j].start - tokens[j - 1].end <= 1 && group < 1000) {
        group = group * 1000 + Number(tokens[j].text);
        j++;
      }
      // «82к» токенизируется как «82» + «к» только с пробелом; слитно — внутри regex не ловится
      last = 0;
    }
    for (; j < tokens.length; j++) {
      const w = tokens[j].text;
      const nv = numberWord(w);
      const mv = MULT[w];
      if (mv) {
        if (w === 'к' || w === 'k') {
          // «85 к» — только если вплотную или через пробел к числу
          if (tokens[j].start - tokens[j - 1].end > 1) break;
        }
        total += (group || 1) * mv;
        group = 0;
        last = Infinity;
        hasMult = true;
        continue;
      }
      if (nv !== undefined && !isDigit && nv < last) {
        group += nv;
        last = nv < 10 ? 0 : nv >= 100 ? 99 : 9;
        continue;
      }
      break;
    }
    total += group;
    // валюта после числа: «долларов», «$», «сом»
    if (j < tokens.length && CUR[tokens[j].text]) {
      currency = CUR[tokens[j].text];
      j++;
    } else if (j + 1 < tokens.length && tokens[j].text === 'в' && /^(долларах|сомах)$/.test(tokens[j + 1].text)) {
      currency = CUR[tokens[j + 1].text];
      j += 2;
    }
    const value = Math.round(total * 100) / 100;
    const isMoney = currency !== undefined || hasMult || value >= 1000;
    res.push({
      value,
      currency,
      hasMultiplier: hasMult,
      start: tokens[startIdx].start,
      end: tokens[j - 1].end,
      tokenIndex: startIdx,
      tokenEnd: j,
      isMoney,
    });
    i = j;
  }
  return res;
}

export function capitalize(s: string): string {
  const t = s.trim();
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

/** Склонение имени в дательный падеж: «Нурлан» → «Нурлану», «Асель» → «Асели», «Айжан» (ж.) — без изменений. */
export function dativeName(fullName: string, gender?: 'f' | 'm'): string {
  const first = fullName.trim().split(/\s+/)[0] ?? fullName;
  const low = first.toLowerCase();
  if (/[ая]$/.test(low)) return first.slice(0, -1) + 'е';
  if (/ия$/.test(low)) return first.slice(0, -1) + 'и';
  if (/ь$/.test(low)) return gender === 'm' ? first.slice(0, -1) + 'ю' : first.slice(0, -1) + 'и';
  if (/й$/.test(low)) return first.slice(0, -1) + 'ю';
  if (gender === 'f') return first;
  if (gender === 'm' || gender === undefined) {
    return /[бвгджзклмнпрстфхцчшщ]$/.test(low) ? first + 'у' : first;
  }
  return first;
}

/** Творительный падеж для «с кем»: «с Нурланом», «с Асель», «с Айжан». */
export function instrumentalName(fullName: string, gender?: 'f' | 'm'): string {
  const first = fullName.trim().split(/\s+/)[0] ?? fullName;
  const low = first.toLowerCase();
  if (/а$/.test(low)) return first.slice(0, -1) + 'ой';
  if (/я$/.test(low)) return first.slice(0, -1) + 'ей';
  if (gender === 'f') return first;
  if (/[бвгджзклмнпрстфхцчшщ]$/.test(low)) return first + 'ом';
  return first;
}

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}
