import { GoogleGenAI } from "@google/genai";

export function getEmbeddingModelName() {
  return process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
}

/**
 * Generate a numeric embedding vector for a single text string using Gemini.
 */
export async function generateTextEmbedding(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("A non-empty text string is required to generate an embedding");
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error("GEMINI_API_KEY is missing in server environment configuration");
  }

  const model = getEmbeddingModelName();
  const ai = new GoogleGenAI({ apiKey });

  const response = await ai.models.embedContent({
    model,
    contents: text,
  });

  const vector = response?.embeddings?.[0]?.values;
  if (!Array.isArray(vector) || vector.length === 0) {
    throw new Error(`Gemini embedding API returned an empty or invalid vector for model ${model}`);
  }

  return vector;
}
