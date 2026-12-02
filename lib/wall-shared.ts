/** One piece of writing on the wall, shared by the API and the client. */
export type Note = {
  id: string;
  /** In lists only the beginning; `long` says there is more. */
  body: string;
  long: boolean;
  author: string;
  /** Lower-case #tags found anywhere in the full text. */
  tags: string[];
  /** Position on the endless surface, in its own pixels. */
  x: number;
  y: number;
  version: number;
  created: string;
};
/** How much of a text a list carries. */
export const previewLength = 700;
