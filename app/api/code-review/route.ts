import { NextRequest } from "next/server";
import OpenAI from "openai";
import { parseAiJson } from "../_utils/extractJson";

const openai = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: "https://openrouter.ai/api/v1",
  timeout: 60_000, // 1 minute
});

export const maxDuration = 60; // seconds

export async function POST(req: NextRequest) {
  try {
    const { content, language, fileName } = await req.json();

    const prompt = `
You are an expert code reviewer. Analyze the following ${language} code and provide a comprehensive review.
Return your analysis in JSON format with the following structure:

{
  "score": number (0-100),
  "issues": [
    {
      "type": "error|warning|info|suggestion",
      "severity": "high|medium|low",
      "line": number (optional),
      "message": "string",
      "rule": "string (optional)",
      "category": "string"
    }
  ],
  "suggestions": ["string"],
  "complexity": {
    "cyclomatic": number,
    "cognitive": number
  },
  "metrics": {
    "linesOfCode": number,
    "duplicateLines": number,
    "testCoverage": number (optional)
  }
}

CODE:
${content}
`;

    const response = await openai.chat.completions.create({
      model: process.env.OPENROUTER_MODEL || "z-ai/glm-4.5-air:free",
      messages: [
        {
          role: "system",
          content:
            "You are a senior code reviewer with expertise in best practices, performance, and maintainability. Always respond with strictly valid JSON only (no markdown fences, no commentary). Escape all double quotes and newlines inside JSON string values.",
        },
        { role: "user", content: prompt },
      ],
      max_tokens: 4500,
      temperature: 0.1,
    });

    const messageContent = response.choices[0]?.message.content;
    if (!messageContent?.trim()) {
      console.error("Code Review Error: AI returned empty content.", {
        finishReason: response.choices[0]?.finish_reason,
      });
      return new Response(JSON.stringify({ error: "Failed to review code" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const reviewResult = parseAiJson(messageContent);

    return new Response(JSON.stringify({ reviewResult }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Code Review Error:", error);
    return new Response(JSON.stringify({ error: "Failed to review code" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
