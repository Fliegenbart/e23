import "server-only";

/** Reads the text out of an uploaded document. The file itself is not kept. */

export const maxUpload = 4 * 1024 * 1024;
const kinds = {
  pdf: [".pdf"],
  docx: [".docx"],
  text: [".txt", ".md", ".markdown", ".text"],
};
export const accepted = Object.values(kinds).flat().join(",");

export async function documentText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  const is = (kind: keyof typeof kinds) =>
    kinds[kind].some((ext) => name.endsWith(ext));
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text: string;
  if (is("pdf")) {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(bytes);
    text = (await extractText(pdf, { mergePages: true })).text;
  } else if (is("docx")) {
    const mammoth = (await import("mammoth")).default;
    text = (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
  } else if (is("text")) {
    text = new TextDecoder("utf-8").decode(bytes);
  } else {
    throw new Error("TYPE");
  }
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
