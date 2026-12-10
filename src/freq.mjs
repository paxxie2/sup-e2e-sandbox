export function countTokens(tokens) {
  const counts = new Map();
  for (const token of tokens) {
    const current = counts.getOrInsert(token, 0);
    counts.set(token, current + 1);
  }
  return counts;
}
