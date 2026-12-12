/**
 * The type of a recording, read from its first bytes: the upload route accepts WebM and MP4
 * (contracts/http-api.md) and the transcriber must be told which it got. Anything that is not
 * recognisably MP4 is sent as WebM, which is what the app records.
 */
export function audioMimeType(audio: Uint8Array): 'audio/webm' | 'audio/mp4' {
  const ftyp = audio.length >= 8 && String.fromCharCode(audio[4]!, audio[5]!, audio[6]!, audio[7]!) === 'ftyp';
  return ftyp ? 'audio/mp4' : 'audio/webm';
}
