import axios from "axios";

const backendUri = (import.meta.env.VITE_BACKEND_URL || "http://localhost:5000").replace(/\/$/, "");

/**
 * Sends a question about a specific property to the property AI endpoint.
 *
 * @param {string} propertyId - The ID of the property.
 * @param {string} question - The user's question about the property.
 * @returns {Promise<object>} The response data from the API.
 */
export const askPropertyQuestion = async (propertyId, question) => {
  const { data } = await axios.post(
    `${backendUri}/api/chat/properties/${propertyId}/retrieve`,
    { question },
    { withCredentials: true }
  );
  return data;
};
