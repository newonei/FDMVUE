import { sha256Hex } from '#/views/fdmmcp/experience/report';

export function draftLines(text: string) {
  return text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
}
export async function draftDigest(observations: string, actions: string) {
  const sections = [draftLines(observations), draftLines(actions)];
  const encoded = sections
    .map(
      (lines) =>
        `${String(lines.length)}\n${lines
          .map((line) => `${line.length}:${line}\n`)
          .join('')}`,
    )
    .join('');
  return sha256Hex(`hrm-draft-v1\n${encoded}`);
}
export async function documentDigest(file: File) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    await file.arrayBuffer(),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}
export function fraction(n: number, d: number) {
  return d ? `${((100 * n) / d).toFixed(1)}%（${n} / ${d}）` : '未测（0 项）';
}
