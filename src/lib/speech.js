export async function analyzeSentence(text, onProgress, options = {}) {
  const original = text.trim();
  if (!original) return null;

  try {
    if (onProgress) onProgress("Analyzing with AI...");

    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: original,
        speechLanguage: options.speechLanguage || "en-IN",
      }),
    });

    if (!res.ok) {
      const errorPayload = await res.json().catch(async () => ({
        error: await res.text().catch(() => "AI analysis failed."),
      }));
      const message = errorPayload.error || "AI analysis failed.";
      console.error("Analysis request failed:", message);
      if (onProgress) onProgress(message);
      return {
        error: true,
        message,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
    }

    const result = await res.json();
    if (!result || !result.corrected) return null;

    if (onProgress) onProgress(result.corrected);

    const corrected = result.corrected.trim();
    const transcript = (result.transcript || original).trim();
    const languageDetected = result.languageDetected || "English";
    const isSameEnglish =
      !result.needsCorrection &&
      languageDetected === "English" &&
      corrected.toLowerCase() === original.toLowerCase();

    if (isSameEnglish) return null;

    return {
      original,
      transcript,
      corrected,
      explanation: result.explanation || "This is a more natural English version.",
      type: result.type || (languageDetected === "English" ? "Grammar" : "Translation"),
      languageDetected,
      alternatives: Array.isArray(result.alternatives) ? result.alternatives.slice(0, 3) : [],
      confidence: Number.isFinite(Number(result.confidence)) ? Number(result.confidence) : 80,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
  } catch (err) {
    console.error("Analysis failed:", err);
  }

  return null;
}
