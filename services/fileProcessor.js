const fs = require('fs');
const path = require('path');

// Text Extraction 
const extractText = async (filePath, fileType) => {
  if (fileType === 'txt') {
    return fs.readFileSync(filePath, 'utf-8');
  }

  if (fileType === 'pdf') {
    const pdfParse = require('pdf-parse');
    const dataBuffer = fs.readFileSync(filePath);
    const data = await pdfParse(dataBuffer);
    return data.text;
  }

  throw new Error(`Unsupported file type: ${fileType}`);
};


const countWords = (text) => {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 0;
  return cleaned.split(' ').filter((w) => w.length > 0).length;
};

//Paragraph Count 
const countParagraphs = (text) => {
  // Split on double newlines or blank lines
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  return paragraphs.length;
};

//  Keyword Extraction 
const STOP_WORDS = new Set([
  'a','an','the','and','or','but','in','on','at','to','for','of','with',
  'by','from','as','is','was','are','were','be','been','being','have',
  'has','had','do','does','did','will','would','could','should','may',
  'might','shall','can','this','that','these','those','i','you','he',
  'she','it','we','they','what','which','who','whom','when','where',
  'why','how','all','both','each','few','more','most','other','some',
  'such','no','not','only','same','so','than','too','very','just','its',
  'their','our','your','his','her','its','my','me','him','us','them',
  'about','after','before','between','into','through','during','above',
  'below','up','down','out','off','over','under','again','then','once',
]);

const extractKeywords = (text, topN = 10) => {
  // Normalize: lowercase, remove punctuation, split
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOP_WORDS.has(w));

  // Count frequency
  const freq = {};
  words.forEach((w) => { freq[w] = (freq[w] || 0) + 1; });

  // Sort by frequency and return top N
  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([word, count]) => ({ word, count }));
};

// Main Processor
const processFile = async (filePath, fileType, onProgress) => {
  // Step 1: Extract text (20%)
  await onProgress(20);
  const text = await extractText(filePath, fileType);

  // Step 2: Word count (40%)
  await onProgress(40);
  const wordCount = countWords(text);

  // Step 3: Paragraph count (60%)
  await onProgress(60);
  const paragraphCount = countParagraphs(text);

  // Step 4: Keywords (80%)
  await onProgress(80);
  const topKeywords = extractKeywords(text, 10);

  // Step 5: Done (100%)
  await onProgress(100);

  return {
    wordCount,
    paragraphCount,
    topKeywords,
  };
};

module.exports = { processFile, extractText, countWords, countParagraphs, extractKeywords };
