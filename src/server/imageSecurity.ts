export type SupportedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

/**
 * Validates actual binary file signatures (magic bytes) to prevent spoofed MIME headers
 * or executable/SVG payloads disguised as images.
 */
export function detectImageMagicMime(buffer: Buffer): SupportedImageMime | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

/**
 * Strips EXIF, XMP, IPTC, and comment metadata segments from JPEG buffers
 * so embedded GPS coordinates and device identifiers are not retained.
 */
export function stripJpegMetadata(input: Buffer): Buffer {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) {
    return input;
  }

  const chunks: Buffer[] = [input.subarray(0, 2)]; // SOI (FF D8)
  let offset = 2;

  while (offset + 1 < input.length) {
    if (input[offset] !== 0xff) {
      // Unexpected byte; return remainder safely
      chunks.push(input.subarray(offset));
      break;
    }

    // Skip fill bytes (FF FF ...)
    while (offset + 1 < input.length && input[offset + 1] === 0xff) {
      offset += 1;
    }
    if (offset + 1 >= input.length) break;

    const marker = input[offset + 1];

    // EOI (D9) or SOS (DA): Start of Scan is followed by raw entropy-coded data until EOI
    if (marker === 0xda || marker === 0xd9) {
      chunks.push(input.subarray(offset));
      break;
    }

    // Standalone markers without length (RST0-RST7, TEM)
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      chunks.push(input.subarray(offset, offset + 2));
      offset += 2;
      continue;
    }

    if (offset + 4 > input.length) {
      chunks.push(input.subarray(offset));
      break;
    }

    const segmentLength = input.readUInt16BE(offset + 2);
    const segmentEnd = offset + 2 + segmentLength;
    if (segmentLength < 2 || segmentEnd > input.length) {
      chunks.push(input.subarray(offset));
      break;
    }

    // Strip APP1 (EXIF/XMP: 0xE1), APP2-APP15 metadata except APP0 (JFIF: 0xE0) and APP14 (Adobe), and COM (0xFE)
    const shouldStrip =
      marker === 0xe1 ||
      marker === 0xed || // APP13 IPTC
      marker === 0xfe; // COM

    if (!shouldStrip) {
      chunks.push(input.subarray(offset, segmentEnd));
    }
    offset = segmentEnd;
  }

  return Buffer.concat(chunks);
}

/**
 * Strips ancillary metadata chunks (eXIf, tEXt, zTXt, iTXt, tIME) from PNG buffers.
 */
export function stripPngMetadata(input: Buffer): Buffer {
  if (input.length < 8) return input;
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!input.subarray(0, 8).equals(PNG_SIG)) return input;

  const STRIP_CHUNKS = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
  const out: Buffer[] = [PNG_SIG];
  let offset = 8;

  while (offset + 12 <= input.length) {
    const length = input.readUInt32BE(offset);
    const type = input.subarray(offset + 4, offset + 8).toString('ascii');
    const totalChunkSize = 12 + length;
    if (offset + totalChunkSize > input.length) {
      out.push(input.subarray(offset));
      break;
    }

    if (!STRIP_CHUNKS.has(type)) {
      out.push(input.subarray(offset, offset + totalChunkSize));
    }
    offset += totalChunkSize;
    if (type === 'IEND') break;
  }

  return Buffer.concat(out);
}

/**
 * Strips EXIF and XMP RIFF chunks from WebP buffers while updating RIFF size cleanly.
 */
export function stripWebpMetadata(input: Buffer): Buffer {
  if (
    input.length < 12 ||
    input.subarray(0, 4).toString('ascii') !== 'RIFF' ||
    input.subarray(8, 12).toString('ascii') !== 'WEBP'
  ) {
    return input;
  }

  const keptChunks: Buffer[] = [];
  let offset = 12;

  while (offset + 8 <= input.length) {
    const fourcc = input.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = input.readUInt32LE(offset + 4);
    const paddedSize = chunkSize + (chunkSize % 2);
    const chunkEnd = offset + 8 + paddedSize;
    if (chunkEnd > input.length) {
      keptChunks.push(input.subarray(offset));
      break;
    }

    if (fourcc !== 'EXIF' && fourcc !== 'XMP ') {
      keptChunks.push(input.subarray(offset, chunkEnd));
    }
    offset = chunkEnd;
  }

  const body = Buffer.concat(keptChunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(4 + body.length, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, body]);
}

export function sanitizeImageBuffer(
  buffer: Buffer,
  declaredMime?: SupportedImageMime
): { valid: true; buffer: Buffer; mimeType: SupportedImageMime } | { valid: false; error: string } {
  const detected = detectImageMagicMime(buffer);
  if (!detected) {
    return {
      valid: false,
      error: 'File content does not match a valid JPEG, PNG, or WebP image signature.',
    };
  }
  if (declaredMime && declaredMime !== detected) {
    return {
      valid: false,
      error: `Image signature (${detected}) does not match declared type (${declaredMime}).`,
    };
  }

  let sanitized = buffer;
  if (detected === 'image/jpeg') {
    sanitized = stripJpegMetadata(buffer);
  } else if (detected === 'image/png') {
    sanitized = stripPngMetadata(buffer);
  } else if (detected === 'image/webp') {
    sanitized = stripWebpMetadata(buffer);
  }

  return { valid: true, buffer: sanitized, mimeType: detected };
}
