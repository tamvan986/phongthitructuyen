// Tích hợp Gemini AI: gọi model, bóc JSON, lấy API key của giáo viên,
// và chuẩn hoá output AI về đúng hình dạng ExamParts (lib/exam-types.ts).
// KHÔNG bao giờ log apiKey hay đưa key vào thông báo lỗi.

import { eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "./db";
import { teachers } from "./db/schema";
import { newId, type ExamParts } from "./exam-types";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export interface GeminiImageInput {
  mimeType: string;
  base64: string;
}

export interface CallGeminiOptions {
  apiKey: string;
  prompt: string;
  images?: GeminiImageInput[];
}

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string }[] };
  }[];
}

/**
 * Gọi Gemini generateContent. Trả về text của candidate đầu tiên.
 * Ném Error với thông báo rõ ràng (không chứa apiKey) khi HTTP lỗi.
 */
export async function callGemini({
  apiKey,
  prompt,
  images,
}: CallGeminiOptions): Promise<string> {
  const parts: Record<string, unknown>[] = [{ text: prompt }];
  for (const img of images ?? []) {
    parts.push({
      inlineData: { mimeType: img.mimeType, data: img.base64 },
    });
  }

  let res: Response;
  try {
    res = await fetch(GEMINI_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { temperature: 0.2 },
      }),
    });
  } catch (err) {
    throw new Error(
      `Không kết nối được tới Gemini: ${
        err instanceof Error ? err.message : "lỗi mạng"
      }`
    );
  }

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        "Gemini API Key không đúng hoặc không có quyền. Kiểm tra lại key trong Cài đặt."
      );
    }
    if (res.status === 429) {
      throw new Error(
        "Gemini đã hết quota (429). Thử lại sau ít phút hoặc dùng API Key khác."
      );
    }
    let detail = "";
    try {
      detail = await res.text();
    } catch {
      // Bỏ qua lỗi đọc body lỗi.
    }
    throw new Error(
      `Gemini trả lỗi HTTP ${res.status}${
        detail ? `: ${detail.slice(0, 300)}` : ""
      }`
    );
  }

  const data = (await res.json()) as GeminiResponse;
  const text =
    data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("") ?? "";
  if (!text.trim()) {
    throw new Error("Gemini không trả về nội dung.");
  }
  return text;
}

/**
 * Bóc JSON từ text AI trả về (chịu được ```json ... ``` và chữ thừa xung quanh).
 * Lỗi thì ném Error "AI trả về không phải JSON hợp lệ".
 */
export function extractJson<T>(text: string): T {
  const candidates: string[] = [];
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) candidates.push(fenced[1].trim());
  candidates.push(text.trim());
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first >= 0 && last > first) candidates.push(text.slice(first, last + 1));

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      // Thử ứng viên tiếp theo.
    }
  }
  throw new Error("AI trả về không phải JSON hợp lệ");
}

/**
 * Lấy Gemini API Key cho giáo viên: ưu tiên key riêng lưu trong
 * teachers.geminiApiKey, sau đó key chung GEMINI_API_KEY, nếu vẫn trống trả null.
 * DB chưa cấu hình hoặc lỗi thì lặng lẽ dùng key chung (không để lộ key trong lỗi).
 */
export async function getGeminiKeyForTeacher(
  teacherId: number
): Promise<string | null> {
  const envKey = process.env.GEMINI_API_KEY?.trim() || null;
  if (!isDbConfigured()) return envKey;
  try {
    const db = getDb();
    const rows = await db
      .select({ key: teachers.geminiApiKey })
      .from(teachers)
      .where(eq(teachers.id, teacherId))
      .limit(1);
    const saved = rows[0]?.key?.trim();
    if (saved) return saved;
  } catch {
    // DB lỗi: dùng key chung nếu có.
  }
  return envKey;
}

// ---------------------------------------------------------------------------
// Chuẩn hoá output AI về ExamParts hợp lệ.
// Mọi JSON Gemini trả về đều phải qua đây trước khi trả về client:
// bù field thiếu bằng mặc định, bỏ câu rỗng, đảm bảo MCQ đủ 4 đáp án,
// Đ/S đủ 4 ý, answer hợp lệ.
// ---------------------------------------------------------------------------

function asString(v: unknown): string {
  if (typeof v === "string") return v;
  if (v == null) return "";
  return String(v);
}

function asPositiveNumber(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function asBool(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (["đúng", "dung", "true", "1", "d", "đ"].includes(s)) return true;
    if (["sai", "false", "0", "s"].includes(s)) return false;
  }
  if (typeof v === "number") return v !== 0;
  return false;
}

export function normalizeExamParts(raw: unknown): ExamParts {
  const obj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const partsRaw =
    obj.parts && typeof obj.parts === "object"
      ? (obj.parts as Record<string, unknown>)
      : obj;

  const parts: ExamParts = { mcq: [], tf: [], short: [], essay: [] };

  // Phần I — Trắc nghiệm nhiều lựa chọn.
  if (Array.isArray(partsRaw.mcq)) {
    for (const item of partsRaw.mcq) {
      if (!item || typeof item !== "object") continue;
      const q = item as Record<string, unknown>;
      const question = asString(q.question).trim();
      if (!question) continue;
      const optsRaw = Array.isArray(q.options)
        ? q.options.map((o) => asString(o).trim())
        : [];
      const options: [string, string, string, string] = ["", "", "", ""];
      for (let i = 0; i < 4; i++) options[i] = optsRaw[i] ?? "";
      let answer =
        typeof q.answer === "number" ? q.answer : Number(q.answer);
      if (!Number.isInteger(answer) || answer < 0 || answer > 3) answer = 0;
      if (!options[answer]) {
        const firstFilled = options.findIndex((o) => o !== "");
        if (firstFilled >= 0) answer = firstFilled;
      }
      parts.mcq.push({
        id: asString(q.id) || newId(),
        question,
        options,
        answer,
        points: asPositiveNumber(q.points, 0.25),
      });
    }
  }

  // Phần II — Đúng/Sai: đúng 4 ý.
  if (Array.isArray(partsRaw.tf)) {
    for (const item of partsRaw.tf) {
      if (!item || typeof item !== "object") continue;
      const q = item as Record<string, unknown>;
      const question = asString(q.question).trim();
      if (!question) continue;
      const stmtsRaw = Array.isArray(q.statements) ? q.statements : [];
      const statements = stmtsRaw.slice(0, 4).map((s) => {
        if (!s || typeof s !== "object") return { text: "", answer: false };
        const st = s as Record<string, unknown>;
        return { text: asString(st.text).trim(), answer: asBool(st.answer) };
      });
      while (statements.length < 4) {
        statements.push({ text: "", answer: false });
      }
      parts.tf.push({
        id: asString(q.id) || newId(),
        question,
        statements,
        pointsPerStatement: asPositiveNumber(q.pointsPerStatement, 0.25),
      });
    }
  }

  // Phần III — Trả lời ngắn.
  if (Array.isArray(partsRaw.short)) {
    for (const item of partsRaw.short) {
      if (!item || typeof item !== "object") continue;
      const q = item as Record<string, unknown>;
      const question = asString(q.question).trim();
      if (!question) continue;
      parts.short.push({
        id: asString(q.id) || newId(),
        question,
        answer: asString(q.answer).trim(),
        points: asPositiveNumber(q.points, 0.5),
      });
    }
  }

  // Phần IV — Tự luận.
  if (Array.isArray(partsRaw.essay)) {
    for (const item of partsRaw.essay) {
      if (!item || typeof item !== "object") continue;
      const q = item as Record<string, unknown>;
      const question = asString(q.question).trim();
      if (!question) continue;
      const rubric = asString(q.rubric).trim();
      parts.essay.push({
        id: asString(q.id) || newId(),
        question,
        ...(rubric ? { rubric } : {}),
        points: asPositiveNumber(q.points, 1),
      });
    }
  }

  return parts;
}
