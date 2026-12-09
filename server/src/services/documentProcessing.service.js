import crypto from "crypto";
import { PDFParse } from "pdf-parse";
import Property from "../models/property.model.js";
import DocumentChunk from "../models/documentChunk.model.js";
import { generateTextEmbedding, getEmbeddingModelName } from "./embedding.service.js";

/**
 * Conservatively clean raw text extracted from a PDF while preserving
 * headings, paragraphs, bullet points, numbers, prices, dates, and
 * meaningful hyphenated words (e.g. "check-in", "pet-friendly").
 */
export function cleanExtractedText(rawText) {
  if (typeof rawText !== "string") {
    return "";
  }

  return rawText
    // Normalize Windows (\r\n) and legacy Mac (\r) line endings to \n
    .replace(/\r\n?/g, "\n")
    // Remove null bytes and invisible ASCII control characters (keep \n and \t)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    // Join words broken across a line-ending hyphen (e.g. "allow-\ned" -> "allowed")
    .replace(/([a-zA-Z])-\n([a-zA-Z])/g, "$1$2")
    // Collapse repeated horizontal spaces/tabs into a single space
    .replace(/[ \t]+/g, " ")
    // Trim leading/trailing spaces on each line
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    // Reduce 3+ consecutive newlines to a single blank line
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extract and clean text from a property's uploaded PDF buffer and persist
 * the result onto the same Property document without altering pdf.data or metadata.
 */
export async function processPropertyPdf({ propertyId, pdfBuffer }) {
  if (!propertyId) {
    throw new Error("propertyId is required for PDF processing");
  }
  if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.length === 0) {
    throw new Error("A non-empty PDF Buffer is required for PDF processing");
  }

  let rawText = "";
  let documentId = "";

  try {
    const existingProperty = await Property.findById(propertyId).select("pdf.documentId");
    documentId = existingProperty?.pdf?.documentId || crypto.randomUUID();

    const parser = new PDFParse({ data: pdfBuffer });
    try {
      const result = await parser.getText();
      rawText = result?.text ?? "";
    } finally {
      await parser.destroy().catch(() => {});
    }

    const cleanedText = cleanExtractedText(rawText);

    if (!cleanedText) {
      const extractionError =
        "No meaningful selectable text could be extracted from the PDF (it may be scanned or image-based).";

      await Property.findByIdAndUpdate(propertyId, {
        $set: {
          "pdf.documentId": documentId,
          "pdf.rawText": rawText,
          "pdf.cleanedText": "",
          "pdf.extractionStatus": "needs_ocr",
          "pdf.extractionError": extractionError,
          "pdf.extractedAt": new Date(),
        },
      });

      return {
        success: false,
        documentId,
        extractionStatus: "needs_ocr",
        extractionError,
      };
    }

    await Property.findByIdAndUpdate(propertyId, {
      $set: {
        "pdf.documentId": documentId,
        "pdf.rawText": rawText,
        "pdf.cleanedText": cleanedText,
        "pdf.extractionStatus": "completed",
        "pdf.extractionError": "",
        "pdf.extractedAt": new Date(),
      },
    });

    return {
      success: true,
      documentId,
      extractionStatus: "completed",
      extractionError: "",
    };
  } catch (error) {
    const extractionError = error?.message || "PDF text extraction failed";
    console.error(`PDF processing failed for property ${propertyId}:`, error);

    await Property.findByIdAndUpdate(propertyId, {
      $set: {
        ...(documentId ? { "pdf.documentId": documentId } : {}),
        "pdf.extractionStatus": "failed",
        "pdf.extractionError": extractionError,
        "pdf.extractedAt": new Date(),
      },
    }).catch((updateErr) => {
      console.error(`Failed to persist PDF extraction error for property ${propertyId}:`, updateErr);
    });

    return {
      success: false,
      documentId,
      extractionStatus: "failed",
      extractionError,
    };
  }
}

function countWords(text) {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function getOverlapSuffix(text, overlapWords) {
  const words = text.trim().split(/\s+/);
  if (words.length <= overlapWords) {
    return text.trim();
  }
  return words.slice(-overlapWords).join(" ");
}

const BOUNDARY_SPLITTERS = [
  // 1. Heading boundaries (markdown headings, numbered sections, or ALL-CAPS headings)
  (text) => text.split(/\n(?=#{1,6}\s|[A-Z][A-Z0-9\s,&-]{3,}:?\n|\d+\.\s+[A-Z])/),
  // 2. Paragraph boundaries
  (text) => text.split(/\n{2,}/),
  // 3. Sentence boundaries
  (text) => text.split(/(?<=[.!?])\s+/),
  // 4. Word boundaries
  (text) => text.split(/\s+/),
];

function splitRecursively(text, splitterIndex = 0, maxWords = 800) {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (countWords(trimmed) <= maxWords || splitterIndex >= BOUNDARY_SPLITTERS.length) {
    return [trimmed];
  }

  const parts = BOUNDARY_SPLITTERS[splitterIndex](trimmed)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length <= 1) {
    return splitRecursively(trimmed, splitterIndex + 1, maxWords);
  }

  const segments = [];
  for (const part of parts) {
    if (countWords(part) > maxWords) {
      segments.push(...splitRecursively(part, splitterIndex + 1, maxWords));
    } else {
      segments.push(part);
    }
  }
  return segments;
}

/**
 * Split text into structure-aware chunks (500-800 words target, ~75 words overlap).
 */
export function buildRecursiveChunks(text, { targetWords = 600, maxWords = 800, overlapWords = 75 } = {}) {
  const segments = splitRecursively(text, 0, maxWords);
  if (segments.length === 0) return [];

  const chunks = [];
  let current = "";

  for (const segment of segments) {
    const candidate = current ? `${current}\n\n${segment}` : segment;
    if (countWords(candidate) <= maxWords) {
      current = candidate;
      if (countWords(current) >= targetWords) {
        chunks.push(current);
        current = getOverlapSuffix(current, overlapWords);
      }
    } else {
      if (current) {
        chunks.push(current);
        const overlap = getOverlapSuffix(current, overlapWords);
        current = overlap ? `${overlap}\n\n${segment}` : segment;
      } else {
        chunks.push(segment);
        current = "";
      }
    }
  }

  if (current && current.trim()) {
    // Avoid emitting a tiny trailing chunk that is only the overlap of the previous chunk
    if (chunks.length === 0 || countWords(current) > overlapWords) {
      chunks.push(current.trim());
    }
  }

  return chunks;
}

/**
 * Chunk a property's cleaned PDF text and persist DocumentChunk records in MongoDB.
 */
export async function chunkPropertyDocument({ propertyId, documentId }) {
  if (!propertyId) {
    throw new Error("propertyId is required for document chunking");
  }

  try {
    const property = await Property.findById(propertyId).select("+pdf.cleanedText pdf.documentId");
    if (!property) {
      throw new Error(`Property not found: ${propertyId}`);
    }

    const cleanedText = property.pdf?.cleanedText?.trim();
    if (!cleanedText) {
      const errorMsg = "Cannot chunk document: Property.pdf.cleanedText is missing or empty";
      console.error(`Chunking aborted for property ${propertyId}: ${errorMsg}`);
      return { success: false, error: errorMsg };
    }

    const effectiveDocumentId = documentId || property.pdf?.documentId || crypto.randomUUID();
    if (!property.pdf?.documentId) {
      await Property.findByIdAndUpdate(propertyId, {
        $set: { "pdf.documentId": effectiveDocumentId },
      });
    }

    const textChunks = buildRecursiveChunks(cleanedText);
    if (textChunks.length === 0) {
      const errorMsg = "Chunking produced zero chunks";
      console.error(`Chunking aborted for property ${propertyId}: ${errorMsg}`);
      return { success: false, error: errorMsg };
    }

    const now = new Date();
    const chunkDocs = textChunks.map((text, index) => ({
      propertyId,
      documentId: effectiveDocumentId,
      chunkIndex: index,
      text,
      createdAt: now,
    }));

    await DocumentChunk.deleteMany({ propertyId, documentId: effectiveDocumentId });
    const insertedChunks = await DocumentChunk.insertMany(chunkDocs);

    return {
      success: true,
      documentId: effectiveDocumentId,
      chunkCount: insertedChunks.length,
    };
  } catch (error) {
    console.error(`Document chunking failed for property ${propertyId}:`, error);
    return {
      success: false,
      error: error?.message || "Document chunking failed",
    };
  }
}

/**
 * Generate and store Gemini embeddings sequentially for all pending/failed chunks
 * belonging to a specific propertyId and documentId.
 */
export async function embedDocumentChunks({ propertyId, documentId }) {
  if (!propertyId || !documentId) {
    throw new Error("Both propertyId and documentId are required to embed document chunks");
  }

  const chunks = await DocumentChunk.find({ propertyId, documentId }).sort({ chunkIndex: 1 });
  const totalChunks = chunks.length;
  let embeddedChunks = 0;
  let skippedChunks = 0;
  let failedChunks = 0;

  if (totalChunks === 0) {
    return { totalChunks: 0, embeddedChunks: 0, skippedChunks: 0, failedChunks: 0 };
  }

  const model = getEmbeddingModelName();
  let expectedDimension = chunks.find(
    (c) => c.embeddingStatus === "completed" && typeof c.embeddingDimension === "number"
  )?.embeddingDimension;

  for (const chunk of chunks) {
    if (
      chunk.embeddingStatus === "completed" &&
      Array.isArray(chunk.embedding) &&
      chunk.embedding.length > 0
    ) {
      skippedChunks += 1;
      continue;
    }

    if (typeof chunk.text !== "string" || !chunk.text.trim()) {
      failedChunks += 1;
      await DocumentChunk.findByIdAndUpdate(chunk._id, {
        $set: {
          embeddingStatus: "failed",
          embeddingError: "Chunk text is empty",
          embeddedAt: new Date(),
        },
      });
      continue;
    }

    try {
      const vector = await generateTextEmbedding(chunk.text);

      if (expectedDimension === undefined) {
        expectedDimension = vector.length;
      } else if (vector.length !== expectedDimension) {
        throw new Error(
          `Inconsistent embedding dimension: expected ${expectedDimension}, got ${vector.length}`
        );
      }

      await DocumentChunk.findByIdAndUpdate(chunk._id, {
        $set: {
          embedding: vector,
          embeddingStatus: "completed",
          embeddingModel: model,
          embeddingDimension: vector.length,
          embeddingError: "",
          embeddedAt: new Date(),
        },
      });
      embeddedChunks += 1;
    } catch (error) {
      failedChunks += 1;
      const safeError = error?.message || "Embedding generation failed";
      console.error(
        `Embedding failed for chunk ${chunk._id} (property ${propertyId}, index ${chunk.chunkIndex}):`,
        safeError
      );

      await DocumentChunk.findByIdAndUpdate(chunk._id, {
        $set: {
          embeddingStatus: "failed",
          embeddingError: safeError,
          embeddedAt: new Date(),
        },
      });
    }
  }

  return {
    totalChunks,
    embeddedChunks,
    skippedChunks,
    failedChunks,
  };
}
