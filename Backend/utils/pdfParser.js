import { createRequire } from "module";

const require = createRequire(import.meta.url);
const pdfModule = require("pdf-parse");

const MAX_CONTEXT_CHARS = 18000;
const MAX_PAGE_CHARS = 2500;
const MAX_STORED_PAGES = 50;

/**
 * Extracts text per page from a PDF buffer so downstream features can cite
 * exact PDF page numbers without ever inventing page references.
 */
export const extractPdfWithPages = async (buffer) => {
    if (!buffer || buffer.length < 5) {
        throw new Error("Invalid or empty PDF file");
    }

    const header = buffer.subarray(0, 5).toString("ascii");
    if (header !== "%PDF-") {
        throw new Error("Uploaded file is not a valid PDF document");
    }

    const pages = [];
    let currentPage = 0;

    const pagerender = async (pageData) => {
        currentPage += 1;
        const pageNum = currentPage;
        const textContent = await pageData.getTextContent();
        let lastY;
        let text = "";

        for (const item of textContent.items) {
            if (lastY === item.transform[5] || lastY === undefined) {
                text += item.str;
            } else {
                text += `\n${item.str}`;
            }
            lastY = item.transform[5];
        }

        const cleaned = text.replace(/\r\n/g, "\n").trim();
        if (cleaned) {
            pages.push({
                pageNumber: pageNum,
                text: cleaned.slice(0, MAX_PAGE_CHARS)
            });
        }
        return cleaned;
    };

    const pdfBytes = new Uint8Array(buffer);
    let rawData;
    if (typeof pdfModule === "function") {
        rawData = await pdfModule(pdfBytes, { pagerender });
    } else if (typeof pdfModule.default === "function") {
        rawData = await pdfModule.default(pdfBytes, { pagerender });
    } else {
        const parser = new pdfModule.PDFParse({ data: pdfBytes });
        rawData = await parser.getText();
    }

    const orderedPages = pages
        .sort((a, b) => a.pageNumber - b.pageNumber)
        .slice(0, MAX_STORED_PAGES);

    let combinedText = "";
    let fullCombinedLen = 0;
    if (orderedPages.length > 0) {
        const joined = orderedPages
            .map((p) => `[PAGE ${p.pageNumber}]\n${p.text}`)
            .join("\n\n");
        fullCombinedLen = joined.length;
        combinedText = joined.slice(0, MAX_CONTEXT_CHARS);
    } else {
        const fallbackRaw = String(rawData?.text || "").trim();
        fullCombinedLen = fallbackRaw.length;
        combinedText = fallbackRaw.slice(0, MAX_CONTEXT_CHARS);
    }

    const totalPages = rawData?.numpages || orderedPages.length || 0;
    const wasTruncated = totalPages > MAX_STORED_PAGES || fullCombinedLen > MAX_CONTEXT_CHARS;

    return {
        text: combinedText,
        pages: orderedPages,
        totalPages,
        extractedPagesCount: orderedPages.length,
        wasTruncated
    };
};

const STOPWORDS = new Set([
    "the", "and", "for", "with", "that", "this", "from", "what", "when", "where",
    "which", "about", "into", "your", "have", "does", "explain", "please", "give",
    "how", "why", "are", "was", "were", "can", "you", "pdf", "page", "notes"
]);

/**
 * Selects the most relevant [PAGE N] blocks from all stored PDF pages for a query.
 * Falls back to stored pdfContext when no query terms match.
 */
export const selectRelevantPdfContext = (pdfPages = [], fallbackContext = "", queryText = "", maxChars = MAX_CONTEXT_CHARS) => {
    if (!Array.isArray(pdfPages) || pdfPages.length === 0) {
        return String(fallbackContext || "").slice(0, maxChars);
    }

    const terms = Array.from(
        new Set(
            String(queryText || "")
                .toLowerCase()
                .split(/[^a-z0-9]+/)
                .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
        )
    );

    if (terms.length === 0) {
        return String(fallbackContext || "").slice(0, maxChars);
    }

    const scored = pdfPages.map((p) => {
        const haystack = String(p.text || "").toLowerCase();
        let score = 0;
        for (const term of terms) {
            if (haystack.includes(term)) {
                score += 1;
            }
        }
        return { pageNumber: p.pageNumber, text: p.text, score };
    });

    const maxScore = Math.max(...scored.map((s) => s.score));
    if (maxScore === 0) {
        return String(fallbackContext || "").slice(0, maxChars);
    }

    const chosen = new Map();
    const ranked = [...scored]
        .filter((s) => s.score > 0)
        .sort((a, b) => b.score - a.score || a.pageNumber - b.pageNumber);

    let usedChars = 0;
    for (const item of ranked) {
        const block = `[PAGE ${item.pageNumber}]\n${item.text}`;
        if (usedChars + block.length + 2 > maxChars && chosen.size > 0) {
            continue;
        }
        chosen.set(item.pageNumber, block);
        usedChars += block.length + 2;
        if (usedChars >= maxChars) break;
    }

    // Include Page 1 for document title/intro context if space permits
    const firstPage = scored.find((s) => s.pageNumber === 1);
    if (firstPage && !chosen.has(1)) {
        const block = `[PAGE 1]\n${firstPage.text}`;
        if (usedChars + block.length + 2 <= maxChars) {
            chosen.set(1, block);
        }
    }

    return Array.from(chosen.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, block]) => block)
        .join("\n\n")
        .slice(0, maxChars);
};
