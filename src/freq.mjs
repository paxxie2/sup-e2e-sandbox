export function countTokens(tokens) {
  const counts = new Map();
  const hasGetOrInsert = typeof counts.getOrInsert === 'function';
  for (const token of tokens) {
    const current = hasGetOrInsert
      ? counts.getOrInsert(token, 0)
      : (counts.get(token) ?? 0);
    counts.set(token, current + 1);
  }
  return counts;
}
