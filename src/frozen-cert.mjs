export function formatTag(name) {
  if (typeof name !== "string") {
    throw new TypeError("name must be a non-empty string");
  }

  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw new TypeError("name must not be empty");
  }

  return trimmed.toLowerCase().replace(/\s+/g, "-");
}
