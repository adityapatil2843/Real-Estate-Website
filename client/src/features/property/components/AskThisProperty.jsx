import React, { useState } from "react";
import { MessageSquare, Loader2 } from "lucide-react";
import { askPropertyQuestion } from "../services/propertyAiApi.js";

/**
 * Reusable component for asking a question about a specific property.
 */
const AskThisProperty = ({ propertyId, demoMode = false }) => {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState(null);
  const [sources, setSources] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || loading) return;

    setError(null);
    setAnswer(null);
    setSources([]);
    setLoading(true);

    try {
      const data = demoMode
        ? await new Promise((resolve) => {
            window.setTimeout(() => {
              resolve({
                success: true,
                data: {
                  answer: `This is a demo answer for “${trimmed}”. The live answer will come from this property's data after the RAG backend is connected.`,
                  sources: [],
                },
              });
            }, 650);
          })
        : await askPropertyQuestion(propertyId, trimmed);

      if (data?.success) {
        setAnswer(data.data?.answer || "No answer returned.");
        setSources(Array.isArray(data.data?.sources) ? data.data.sources : []);
      } else {
        setError(data?.message || "Unable to get an answer right now.");
      }
    } catch (err) {
      setError(
        err.response?.data?.message || "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
      <div className="flex items-center gap-2 mb-4">
        <MessageSquare className="w-5 h-5 text-indigo-600" aria-hidden="true" />
        <h3 className="text-lg font-bold text-gray-900">Ask this property</h3>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
        <label htmlFor={`ask-property-${propertyId}`} className="sr-only">
          Ask a question about this property
        </label>
        <input
          id={`ask-property-${propertyId}`}
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about parking, check-in, amenities, or house rules"
          disabled={loading}
          className="flex-1 px-4 py-2.5 text-sm border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-gray-100"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="px-5 py-2.5 bg-indigo-600 text-white text-sm font-semibold rounded-xl hover:bg-indigo-700 transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Asking...</span>
            </>
          ) : (
            <span>Ask</span>
          )}
        </button>
      </form>

      <div aria-live="polite" aria-busy={loading} className="mt-4">
        {loading && (
          <p className="text-sm text-gray-500">Finding an answer...</p>
        )}

        {error && (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        )}

        {answer && !loading && (
          <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-100 text-sm text-gray-800 space-y-2">
            <p>{answer}</p>
            {sources.length > 0 && (
              <p className="text-xs font-medium text-indigo-700">
                Based on this property&apos;s rules
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

export default AskThisProperty;
