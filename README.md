# Document Q&A Website

A JavaScript (Node.js + Express + Vanilla JS) web application where users can upload 2–3 PDF documents at once, ask questions grounded strictly in the uploaded files, view file and page citations, and preserve chat history.

## How to Run It
1. Clone this repository and open the folder:
   ```bash
   git clone <YOUR_GITHUB_REPO_URL>
   cd kuroshio-doc-qa
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create a `.env` file in the root folder and add your Gemini API key:
   ```
   GEMINI_API_KEY=your_gemini_api_key_here
   PORT=3000
   ```
4. Start the server:
   ```bash
   npm start
   ```
5. Open http://localhost:3000 in your browser, upload 2–3 PDFs, and ask questions.

## How I Split the PDFs
- **By page first:** Text is extracted page by page using a custom `pagerender` function in `pdf-parse`, so each page keeps an exact 1-based page number.
- **Chunk size and overlap:** Each page's normalized text is split into chunks of 700 characters with a 120-character overlap. A 700-character size keeps tables, energy numbers, and maintenance entries concise so retrieval stays accurate, while the 120-character overlap prevents sentences or figures at chunk boundaries from being cut in half.
- **Tracking file name and page number:** Every chunk is stored as `{ id, fileName, page, text }`. When the top relevant chunks are sent to Gemini, each chunk is prefixed with `[File: <fileName> | Page: <page>]`, and the system prompt instructs the model to cite `(Source: <fileName>, page <page>)` or clearly state when an answer is not in the PDFs.

## Screenshots of the 5 Test Questions

**1. What was the total energy consumption of the building in Q3 2026?**
![Q1](screenshots/untitled.png)

**2. Which system used the most energy, and what was its share?**
![Q2](screenshots/scr2.png)

**3. When was Chiller 2 serviced?**
![Q3](screenshots/scr3.png)

**4. What is the capacity of the building's solar panels?**
![Q4](screenshots/scr4.png)

**5. What was the total energy cost for Q4 2026?**
![Q5](screenshots/scr5.png)

## AI Tools Used
- Gemini (gemini-3.5-flash-lite via @google/genai) for grounded question answering inside the app.
- Gemini for guidance while structuring the Node.js/Express application and README.
