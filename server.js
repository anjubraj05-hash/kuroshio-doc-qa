import express from "express";
import multer from "multer";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const upload = multer({ storage: multer.memoryStorage() });
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

app.use(express.json());
app.use(express.static("public"));

// Stores chunks in memory: { id, fileName, page, text }
let documentChunks = [];

// Extract text page by page so every page keeps its real page number
async function extractPages(buffer) {
  const pages = [];
  await pdfParse(buffer, {
    pagerender: async (pageData) => {
      const content = await pageData.getTextContent({
        normalizeWhitespace: false,
        disableCombineTextItems: false,
      });
      let lastY;
      let text = "";
      for (const item of content.items) {
        if (lastY === item.transform[5] || lastY === undefined) {
          text += item.str;
        } else {
          text += "\n" + item.str;
        }
        lastY = item.transform[5];
      }
      pages.push(text);
      return text;
    },
  });
  return pages;
}

function chunkPdfPages(fileName, pages, chunkSize = 700, overlap = 120) {
  const chunks = [];

  pages.forEach((pageText, index) => {
    const pageNumber = index + 1;
    const cleaned = pageText.replace(/\s+/g, " ").trim();
    if (!cleaned) return;

    let start = 0;
    let chunkIndex = 0;
    while (start < cleaned.length) {
      const end = Math.min(start + chunkSize, cleaned.length);
      const slice = cleaned.slice(start, end).trim();
      if (slice) {
        chunks.push({
          id: `${fileName}-p${pageNumber}-c${chunkIndex++}`,
          fileName,
          page: pageNumber,
          text: slice,
        });
      }
      if (end === cleaned.length) break;
      start += chunkSize - overlap;
    }
  });

  return chunks;
}

function retrieveRelevantChunks(question, chunks, topK = 8) {
  const terms = question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const scored = chunks.map((chunk) => {
    const lower = chunk.text.toLowerCase();
    let score = 0;
    for (const term of terms) {
      if (lower.includes(term)) score += 1;
    }
    return { chunk, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, topK).map((s) => s.chunk);
  return top.length > 0 ? top : chunks.slice(0, topK);
}

app.post("/api/upload", upload.array("pdfs", 3), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: "Please upload at least 1 PDF." });
    }
    if (req.files.length > 3) {
      return res.status(400).json({ error: "Maximum 3 PDFs allowed." });
    }

    const newChunks = [];
    const uploadedNames = [];

    for (const file of req.files) {
      const pages = await extractPages(file.buffer);
      const chunks = chunkPdfPages(file.originalname, pages);
      newChunks.push(...chunks);
      uploadedNames.push(file.originalname);
    }

    documentChunks = newChunks;

    res.json({
      message: `Uploaded ${uploadedNames.length} PDF(s) (${documentChunks.length} chunks indexed).`,
      files: uploadedNames,
    });
  } catch (err) {
    console.error("Upload error:", err);
    res.status(500).json({ error: "Failed to read uploaded PDFs." });
  }
});

app.post("/api/ask", async (req, res) => {
  try {
    const { question } = req.body;
    if (!question || !question.trim()) {
      return res.status(400).json({ error: "Please enter a question." });
    }
    if (documentChunks.length === 0) {
      return res.status(400).json({
        answer: "Please upload PDFs first before asking a question.",
      });
    }

    const relevant = retrieveRelevantChunks(question, documentChunks, 8);
    const contextBlock = relevant
      .map((c) => `[File: ${c.fileName} | Page: ${c.page}]\n${c.text}`)
      .join("\n\n---\n\n");

    const systemInstruction = `
You are a strict Document Q&A assistant.
Rules:
1. Answer ONLY using facts explicitly written in the CONTEXT below.
2. Do NOT use outside knowledge, guess, or make up any answer.
3. If the answer is not in the CONTEXT, reply clearly: "I cannot find this information in the uploaded PDFs."
4. Always cite the exact source file and page number in this format: (Source: <fileName>, page <page>).
`.trim();

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: `CONTEXT:\n${contextBlock}\n\nQUESTION:\n${question}`,
      config: {
        systemInstruction,
        temperature: 0,
      },
    });

    res.json({ answer: response.text });
  } catch (err) {
    console.error("Ask error:", err);
    res.status(500).json({ error: "Error getting answer from Gemini API." });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
