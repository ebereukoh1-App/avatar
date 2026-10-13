// Runs in a bounded child process with no inherited API credentials. Documents
// are parsed as data; originals are never written to disk or served to browsers.
import { Parser } from "htmlparser2";
import yauzl from "yauzl";

const MAX_BYTES = 5 * 1024 * 1024,
  MAX_TEXT = 200_000;
class ImportError extends Error {}
function assert(condition, message) {
  if (!condition) throw new ImportError(message);
}
async function readInput() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    assert(size <= MAX_BYTES, "Document exceeds 5 MB.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function docx(buffer) {
  const zip = await new Promise((resolve, reject) =>
    yauzl.fromBuffer(
      buffer,
      { lazyEntries: true, validateEntrySizes: true, strictFileNames: true },
      (e, value) => (e ? reject(e) : resolve(value)),
    ),
  );
  let count = 0,
    total = 0,
    xml;
  await new Promise((resolve, reject) => {
    function fail(e) {
      zip.close();
      reject(e);
    }
    zip.on("error", fail);
    zip.on("end", resolve);
    zip.on("entry", (entry) => {
      try {
        count++;
        total += entry.uncompressedSize;
        assert(
          count <= 2000 && total <= 25 * 1024 * 1024,
          "DOCX archive is too large when expanded.",
        );
        assert(
          !(entry.generalPurposeBitFlag & 1),
          "Password-protected documents are not supported.",
        );
        if (entry.fileName !== "word/document.xml") {
          zip.readEntry();
          return;
        }
        assert(!xml, "DOCX has duplicate main documents.");
        assert(
          entry.uncompressedSize <= 4 * 1024 * 1024,
          "DOCX text is too large. Split the document.",
        );
        zip.openReadStream(entry, (e, stream) => {
          if (e) {
            fail(e);
            return;
          }
          const chunks = [];
          let length = 0;
          stream.on("error", fail);
          stream.on("data", (chunk) => {
            length += chunk.length;
            if (length > 4 * 1024 * 1024) {
              stream.destroy();
              fail(new ImportError("DOCX text is too large."));
            } else chunks.push(chunk);
          });
          stream.on("end", () => {
            xml = Buffer.concat(chunks).toString("utf8");
            zip.readEntry();
          });
        });
      } catch (e) {
        fail(e);
      }
    });
    zip.readEntry();
  });
  assert(xml, "This file is not a supported DOCX document.");
  assert(!/<!DOCTYPE|<!ENTITY/i.test(xml), "XML entities are not supported.");
  let text = "",
    inText = false,
    deleted = 0;
  const parser = new Parser(
    {
      onopentag(name) {
        if (name === "w:del") deleted++;
        if (name === "w:t" && !deleted) inText = true;
        if (!deleted && ["w:tab", "w:br"].includes(name)) text += "\n";
      },
      ontext(value) {
        if (inText) text += value;
        assert(
          text.length <= MAX_TEXT,
          "Document exceeds 200,000 characters. Split it into smaller files.",
        );
      },
      onclosetag(name) {
        if (name === "w:t") inText = false;
        if (name === "w:del") deleted--;
        if (name === "w:p" || name === "w:tr") text += "\n";
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  parser.end(xml);
  return {
    pages: [{ text, label: "Document text" }],
    warning:
      "Main document text only. Images, comments, headers, footers, and embedded files are not imported. Review tables and formatting.",
  };
}

async function pdf(buffer) {
  assert(
    buffer.subarray(0, 5).toString() === "%PDF-",
    "The file does not have a PDF signature.",
  );
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    useWorkerFetch: false,
    verbosity: 0,
    stopAtErrors: true,
  });
  try {
    const doc = await task.promise;
    assert(
      doc.numPages <= 100,
      "PDF exceeds 100 pages. Split it into smaller files.",
    );
    const pages = [];
    let total = 0,
      empty = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) =>
          "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "",
        )
        .join("")
        .trim();
      total += text.length;
      assert(
        total <= MAX_TEXT,
        "Document exceeds 200,000 characters. Split it into smaller files.",
      );
      if (!text) empty++;
      pages.push({ text, label: `Page ${n}`, page: n });
      page.cleanup();
    }
    assert(
      total > 0,
      "This PDF contains no extractable text. Run OCR on scanned pages first.",
    );
    return {
      pages,
      warning: empty
        ? `${empty} page(s) have no readable text. Scans and image content need OCR; review the extraction.`
        : "PDF reading order and tables can differ from the original. Review the extracted text.",
    };
  } finally {
    await task.destroy();
  }
}

try {
  const bytes = await readInput(),
    kind = process.argv[2];
  let result;
  if (kind === "pdf") result = await pdf(bytes);
  else if (kind === "docx") result = await docx(bytes);
  else if (kind === "txt" || kind === "md") {
    let text;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new ImportError("Save the text file as UTF-8 and upload it again.");
    }
    assert(!text.includes("\0"), "Binary files are not supported as text.");
    assert(
      text.length <= MAX_TEXT,
      "Document exceeds 200,000 characters. Split it into smaller files.",
    );
    result = { pages: [{ text, label: "Document text" }] };
  } else throw new ImportError("Use PDF, DOCX, TXT, or Markdown.");
  assert(
    result.pages.some((page) => page.text.trim()),
    "No readable text was found in this document.",
  );
  process.stdout.write(JSON.stringify(result));
} catch (e) {
  process.stdout.write(
    JSON.stringify({
      error:
        e instanceof ImportError
          ? e.message
          : "Could not read this document. It may be damaged, encrypted, or unsupported. Export a text-based PDF, DOCX, or UTF-8 text file.",
    }),
  );
  process.exitCode = 1;
}
