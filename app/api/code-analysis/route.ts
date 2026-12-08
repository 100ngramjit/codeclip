import { NextRequest } from "next/server";
import OpenAI from "openai";
import { parseAiJson } from "../_utils/extractJson";

const openai = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: "https://openrouter.ai/api/v1",
  timeout: 60_000, // 1 minute — free-tier models can be slow
});

export const maxDuration = 60; // seconds

export async function POST(req: NextRequest) {
  try {
    const { content, language, fileName } = await req.json();

    const prompt = `
You are a world-class static code analysis and auditing tool. 
Scan the provided ${language} code for:
- complexity (cyclomatic, cognitive, halstead),
- maintainability,
- potential code smells and duplications,
- security issues and vulnerabilities,
- performance issues,
- metrics: lines of code, comments, dependencies, technical debt, etc.

Return a complete JSON in this structure without the json identifier backticks at the start and end:
{
  "overall": {
    "score": number,
    "grade": "A|B|C|D|F",
    "maintainabilityIndex": number 
  },
  "complexity": {
    "cyclomatic": number,
    "cognitive": number,
    "halstead": {
      "difficulty": number,
      "effort": number,
      "volume": number
    }
  },
  "quality": {
    "codeSmells": [
      {
        "type": "",
        "severity": "",
        "message": "",
        "line": number,
        "suggestion": ""
      }
    ],
    "duplications": [
      {
        "lines": "",
        "occurrences": number,
        "suggestion": ""
      }
    ],
    "testability": number
  },
  "performance": {
    "potentialIssues": [
      {
        "type": "",
        "impact": "",
        "description": "",
        "suggestion": ""
      }
    ],
    "optimizationOpportunities": [
      "string"
    ]
  },
  "security": {
    "vulnerabilities": [
      {
        "type": "",
        "severity": "",
        "description": "",
        "recommendation": ""
      }
    ],
    "riskScore": number
  },
  "metrics": {
    "linesOfCode": number,
    "linesOfComments": number,
    "commentRatio": number,
    "dependencies": number,
    "technicalDebt": ""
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
            "You are a senior static analysis bot. Always respond with strictly valid JSON only (no markdown fences, no commentary). Escape all double quotes and newlines inside JSON string values.",
        },
        { role: "user", content: prompt },
      ],
      max_tokens: 6000,
      temperature: 0.1,
    });

    const messageContent = response.choices[0]?.message.content;
    if (!messageContent?.trim()) {
      console.error("Analysis Error: AI returned empty content.", {
        finishReason: response.choices[0]?.finish_reason,
      });
      return new Response(
        JSON.stringify({ error: "AI returned empty analysis." }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const analysis = parseAiJson(messageContent);

    return new Response(JSON.stringify({ analysis }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Analysis Error:", error);
    return new Response(JSON.stringify({ error: "Failed to analyze code" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
