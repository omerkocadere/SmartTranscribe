/** Case- and accent-insensitive form for Turkish search: "İstanbul", "ISTANBUL" and "istanbul" all fold to "istanbul". */
export function trFold(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i');
}
