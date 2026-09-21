export function encodeNonByteStringHeaderCharacters(value) {
  return Array.from(String(value), (character) =>
    character.codePointAt(0) > 255 ? encodeURIComponent(character) : character,
  ).join('');
}
