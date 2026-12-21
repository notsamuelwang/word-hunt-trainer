'use strict';
(() => {
  function normalize(pattern = '') {
    if (typeof pattern !== 'string' || /[^A-Za-z*?_\s]/.test(pattern)) {
      throw new Error('Use letters, spaces, *, ? or _.');
    }
    return pattern.replace(/\s/g, '').replace(/_/g, '?').replace(/\*+/g, '*').toUpperCase();
  }

  // Only the latest star needs a retry position. Never build a regex from user input.
  function matches(word, pattern) {
    let i = 0, j = 0, star = -1, retry = 0;
    while (i < word.length) {
      if (pattern[j] === '*') {
        star = j++;
        retry = i;
      } else if (pattern[j] === '?' || pattern[j] === word[i]) {
        i++;
        j++;
      } else if (star >= 0) {
        j = star + 1;
        i = ++retry;
      } else {
        return false;
      }
    }
    return j === pattern.length || (j + 1 === pattern.length && pattern[j] === '*');
  }

  function compile(pattern, min = 3, max = 25) {
    min = Number(min);
    max = Number(max);
    if (![min, max].every(n => Number.isInteger(n) && n >= 3 && n <= 25)) {
      throw new Error('Choose whole lengths from 3 to 25.');
    }
    if (min > max) throw new Error('Minimum length cannot exceed the maximum.');
    const rule = normalize(pattern);
    const required = rule.replace(/\*/g, '').length;
    if (required > max) return () => false;
    const plain = !rule.includes('*') && !rule.includes('?');
    const floor = Math.max(min, required);
    const ceiling = !plain && !rule.includes('*') ? required : max;
    return word => word.length >= floor && word.length <= ceiling &&
      (plain ? word.includes(rule) : matches(word, rule));
  }

  function filter(words, pattern, min, max) {
    return words.filter(compile(pattern, min, max));
  }

  window.WordSearch = Object.freeze({ normalize, compile, filter });
})();
