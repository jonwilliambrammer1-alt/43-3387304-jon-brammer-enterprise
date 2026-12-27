import crypto from 'crypto';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFObject,
  PDFRawStream,
  PDFRef,
  PDFString,
} from 'pdf-lib';

// Standard PDF Reference 1.7 Section 7.6.3.3 password padding string
const PDF_PASSWORD_PADDING = Buffer.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41,
  0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80,
  0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

function applyRc4(key: Uint8Array, data: Uint8Array): Buffer {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 0xff;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
  }
  const out = Buffer.alloc(data.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) & 0xff;
    j = (j + s[i]) & 0xff;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
    out[k] = data[k] ^ s[(s[i] + s[j]) & 0xff];
  }
  return out;
}

function readBytesValue(obj: unknown): Buffer {
  if (obj instanceof PDFHexString || obj instanceof PDFString) {
    return Buffer.from(obj.asBytes());
  }
  throw new Error('Expected PDF string/hex bytes in /Encrypt dictionary.');
}

function decryptStringsInObject(
  node: PDFObject,
  objectKey: Uint8Array
): PDFObject {
  if (node instanceof PDFHexString || node instanceof PDFString) {
    const decrypted = applyRc4(objectKey, node.asBytes());
    return PDFHexString.of(decrypted.toString('hex'));
  }
  if (node instanceof PDFArray) {
    for (let i = 0; i < node.size(); i++) {
      const item = node.get(i);
      const updated = decryptStringsInObject(item, objectKey);
      if (updated !== item) {
        node.set(i, updated);
      }
    }
  } else if (node instanceof PDFDict) {
    for (const [key, val] of node.entries()) {
      const updated = decryptStringsInObject(val, objectKey);
      if (updated !== val) {
        node.set(key, updated);
      }
    }
  }
  return node;
}

/**
 * Decrypts empty-password Standard RC4 (V=1/2, R=2/3) encrypted PDFs such as
 * IRS notices before merging with pdf-lib, because pdf-lib ignoreEncryption leaves
 * compressed content streams encrypted when copied into a new unencrypted document.
 */
export async function loadDecryptedPdfDocument(
  rawBytes: Uint8Array
): Promise<PDFDocument> {
  const doc = await PDFDocument.load(rawBytes, { ignoreEncryption: true });
  if (!doc.isEncrypted) {
    return doc;
  }

  const encryptEntry = doc.context.trailerInfo.Encrypt;
  const encryptObj = doc.context.lookup(encryptEntry);
  if (!(encryptObj instanceof PDFDict)) {
    throw new Error('Encrypted PDF is missing a valid /Encrypt dictionary.');
  }

  const filterName = encryptObj.get(PDFName.of('Filter'));
  const vObj = encryptObj.get(PDFName.of('V'));
  const rObj = encryptObj.get(PDFName.of('R'));
  const pObj = encryptObj.get(PDFName.of('P'));
  const oObj = encryptObj.get(PDFName.of('O'));
  const uObj = encryptObj.get(PDFName.of('U'));
  const lengthObj = encryptObj.get(PDFName.of('Length'));

  const vNum = vObj instanceof PDFNumber ? vObj.asNumber() : 0;
  const rNum = rObj instanceof PDFNumber ? rObj.asNumber() : 0;

  if (
    filterName?.toString() !== '/Standard' ||
    (vNum !== 1 && vNum !== 2) ||
    (rNum !== 2 && rNum !== 3)
  ) {
    throw new Error(
      'Encrypted PDF uses an unsupported encryption handler or requires decryption before merging.'
    );
  }

  if (!(pObj instanceof PDFNumber) || !oObj || !uObj) {
    throw new Error('Encrypted PDF has an incomplete /Standard encryption entry.');
  }

  const lengthBits = lengthObj instanceof PDFNumber ? lengthObj.asNumber() : 40;
  const keyLen = Math.max(5, Math.min(16, Math.floor(lengthBits / 8)));
  const ownerHash = readBytesValue(oObj);
  const userHash = readBytesValue(uObj);

  const idEntry = doc.context.lookup(doc.context.trailerInfo.ID);
  const id0 =
    idEntry instanceof PDFArray && idEntry.size() > 0
      ? readBytesValue(doc.context.lookup(idEntry.get(0)))
      : Buffer.alloc(0);

  const pBuf = Buffer.alloc(4);
  pBuf.writeInt32LE(pObj.asNumber(), 0);

  let hash = crypto
    .createHash('md5')
    .update(PDF_PASSWORD_PADDING)
    .update(ownerHash)
    .update(pBuf)
    .update(id0)
    .digest();

  if (rNum >= 3) {
    for (let i = 0; i < 50; i++) {
      hash = crypto.createHash('md5').update(hash.subarray(0, keyLen)).digest();
    }
  }
  const fileKey = hash.subarray(0, keyLen);

  let isEmptyUserPassword = false;
  if (rNum === 2) {
    const expectedU = applyRc4(fileKey, PDF_PASSWORD_PADDING);
    isEmptyUserPassword = userHash.subarray(0, 32).equals(expectedU);
  } else {
    const digest = crypto
      .createHash('md5')
      .update(PDF_PASSWORD_PADDING)
      .update(id0)
      .digest();
    let expectedU = applyRc4(fileKey, digest);
    for (let i = 1; i <= 19; i++) {
      const xorKey = Buffer.from(fileKey.map((b) => b ^ i));
      expectedU = applyRc4(xorKey, expectedU);
    }
    isEmptyUserPassword = userHash.subarray(0, 16).equals(expectedU);
  }

  if (!isEmptyUserPassword) {
    throw new Error(
      'Encrypted PDF requires a user password and cannot be merged automatically.'
    );
  }

  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (encryptEntry instanceof PDFRef && ref.tag === encryptEntry.tag) {
      continue;
    }
    const suffix = Buffer.alloc(5);
    suffix.writeUIntLE(ref.objectNumber, 0, 3);
    suffix.writeUInt16LE(ref.generationNumber, 3);
    const objKey = crypto
      .createHash('md5')
      .update(fileKey)
      .update(suffix)
      .digest()
      .subarray(0, Math.min(16, keyLen + 5));

    if (obj instanceof PDFRawStream) {
      decryptStringsInObject(obj.dict, objKey);
      const decryptedStream = PDFRawStream.of(
        obj.dict,
        applyRc4(objKey, obj.contents)
      );
      doc.context.assign(ref, decryptedStream);
    } else {
      decryptStringsInObject(obj, objKey);
    }
  }

  if (encryptEntry instanceof PDFRef) {
    doc.context.delete(encryptEntry);
  }
  delete doc.context.trailerInfo.Encrypt;

  const cleanBytes = await doc.save({ useObjectStreams: false });
  return PDFDocument.load(cleanBytes);
}
