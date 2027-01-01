import { env } from '../config/env';

export async function generateGeminiText(
  prompt: string,
  options?: { jsonMode?: boolean }
): Promise<string | null> {
  if (!env.geminiApiKey) return null;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${env.geminiApiKey}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      ...(options?.jsonMode
        ? { generationConfig: { responseMimeType: 'application/json' } }
        : {}),
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini API responded with status ${res.status}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
}