export type LineEnding = 'CRLF' | 'LF';

export interface DecodedFile {
  text: string;
  eol: LineEnding;
  bom: boolean;
  encoding: 'utf-8' | 'utf-16le' | 'utf-16be';
}

export function detectEol(text: string, fallback: LineEnding = process.platform === 'win32' ? 'CRLF' : 'LF'): LineEnding {
  const crlfIdx = text.indexOf('\r\n');
  const lfIdx = text.indexOf('\n');
  if (crlfIdx !== -1) return 'CRLF';
  if (lfIdx !== -1) return 'LF';
  return fallback;
}

export function decodeBuffer(buf: Uint8Array): DecodedFile {
  let bom = false;
  let encoding: DecodedFile['encoding'] = 'utf-8';
  let slice = buf;

  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    bom = true;
    encoding = 'utf-8';
    slice = buf.subarray(3);
  } else if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    bom = true;
    encoding = 'utf-16le';
    slice = buf.subarray(2);
  } else if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    bom = true;
    encoding = 'utf-16be';
    slice = buf.subarray(2);
  }

  let text: string;
  if (encoding === 'utf-16le') {
    text = new TextDecoder('utf-16le').decode(slice);
  } else if (encoding === 'utf-16be') {
    // Swap bytes to decode as utf-16le
    const swapped = new Uint8Array(slice.length);
    for (let i = 0; i + 1 < slice.length; i += 2) {
      swapped[i] = slice[i + 1]!;
      swapped[i + 1] = slice[i]!;
    }
    text = new TextDecoder('utf-16le').decode(swapped);
  } else {
    text = new TextDecoder('utf-8').decode(slice);
  }

  const eol = detectEol(text);
  return { text, eol, bom, encoding };
}

export function normalizeEol(text: string, eol: LineEnding): string {
  const lf = text.replace(/\r\n/g, '\n');
  return eol === 'CRLF' ? lf.replace(/\n/g, '\r\n') : lf;
}

export function encodeText(
  text: string,
  opts: { eol: LineEnding; bom: boolean; encoding?: DecodedFile['encoding'] }
): Uint8Array {
  const normalized = normalizeEol(text, opts.eol);
  const encoding = opts.encoding ?? 'utf-8';

  if (encoding === 'utf-16le') {
    const body = Buffer.from(normalized, 'utf16le');
    if (!opts.bom) return body;
    return Buffer.concat([Buffer.from([0xff, 0xfe]), body]);
  }

  const body = new TextEncoder().encode(normalized);
  if (!opts.bom) return body;
  const out = new Uint8Array(3 + body.length);
  out[0] = 0xef;
  out[1] = 0xbb;
  out[2] = 0xbf;
  out.set(body, 3);
  return out;
}
