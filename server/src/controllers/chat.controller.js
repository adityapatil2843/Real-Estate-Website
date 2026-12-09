import { retrieveRelevantChunks, generatePropertyAnswer } from "../services/rag.service.js";

export const retrievePropertyContext = async (req, res) => {
  try {
    const propertyId = req.params.propertyId || req.body?.propertyId;
    const { question, limit } = req.body || {};

    if (!propertyId) {
      return res.status(400).json({
        success: false,
        message: "propertyId is required",
      });
    }

    if (typeof question !== "string" || !question.trim()) {
      return res.status(400).json({
        success: false,
        message: "question is required",
      });
    }

    const chunks = await retrieveRelevantChunks({
      propertyId,
      question,
      limit,
    });

    console.log("[RAG DEBUG] Controller retrieval summary:", {
      propertyId,
      retrievalResultCount: chunks.length,
      llmGenerationCalled: true,
    });

    const { answer, provider } = await generatePropertyAnswer({
      propertyId,
      question,
      chunks,
    });

    const sources = chunks.map((chunk) => ({
      documentId: chunk.documentId,
      chunkIndex: chunk.chunkIndex,
      score: chunk.score,
    }));

    return res.status(200).json({
      success: true,
      data: {
        propertyId,
        question: question.trim(),
        answer,
        provider,
        sources,
      },
    });
  } catch (error) {
    console.error("Property context retrieval error:", error.message);
    const isDev = process.env.NODE_ENV !== "production";
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to retrieve property context",
      ...(isDev && error.debug ? { debug: error.debug } : {}),
    });
  }
};
