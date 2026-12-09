import mongoose from "mongoose";

const documentChunkSchema = new mongoose.Schema({
  propertyId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: "Property",
    index: true,
  },
  documentId: {
    type: String,
    required: true,
    index: true,
  },
  chunkIndex: {
    type: Number,
    required: true,
    min: 0,
  },
  text: {
    type: String,
    required: true,
  },
  embedding: {
    type: [Number],
    default: undefined,
  },
  embeddingStatus: {
    type: String,
    enum: ["pending", "completed", "failed"],
    default: "pending",
  },
  embeddingModel: {
    type: String,
  },
  embeddingDimension: {
    type: Number,
  },
  embeddingError: {
    type: String,
  },
  embeddedAt: {
    type: Date,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

documentChunkSchema.index({ propertyId: 1, documentId: 1, chunkIndex: 1 }, { unique: true });

export default mongoose.model("DocumentChunk", documentChunkSchema);
