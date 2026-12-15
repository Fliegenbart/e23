/**
 * Text with the little Markdown the essays use: ## headings, > quotes,
 * **emphasis**, links, and #tags turned into buttons that pick a theme.
 */
export function Words({ text, pick }: { text: string; pick: (tag: string) => void }) {
  const inline = (line: string, key: number) =>
    line.split(/(\*\*[^*\n]+\*\*)/).map((bold, j) => {
      const strong = bold.startsWith("**") && bold.endsWith("**") && bold.length > 4;
      const plain = (text: string) =>
        text
        .split(/(?<![\p{L}\p{N}_#])(#[\p{L}\p{N}_-]{2,40}|https:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/u)
        .map((part, i) =>
          i % 2 && part.startsWith("https://") ? (
            <a key={i} href={part} target="_blank" rel="noopener noreferrer">
              {part.replace(/^https:\/\/(www\.)?/, "").slice(0, 60)}
            </a>
          ) : i % 2 ? (
            <button key={i} type="button" className="orb-tag" onClick={() => pick(part.slice(1).toLowerCase())}>
              {part}
            </button>
          ) : (
            part
          ),
        );
      // *italic*, but not the star in Designer*innen.
      const parts = (strong ? bold.slice(2, -2) : bold)
        .split(/((?<![\p{L}\p{N}*])\*[^*\s](?:[^*\n]*[^*\s])?\*(?![\p{L}\p{N}]))/u)
        .map((bit, k) => (k % 2 ? <em key={k}>{plain(bit.slice(1, -1))}</em> : <span key={k}>{plain(bit)}</span>));
      return strong ? <strong key={`${key}-${j}`}>{parts}</strong> : <span key={`${key}-${j}`}>{parts}</span>;
    });
  return (
    <>
      {text.split("\n").map((line, i) => {
        const heading = line.match(/^#{2,3} (.*)$/);
        const quote = line.match(/^> ?(.*)$/);
        return (
          <span key={i}>
            {i > 0 && "\n"}
            {heading ? (
              <strong className="orb-heading">{inline(heading[1], i)}</strong>
            ) : quote ? (
              <em className="orb-quote">{inline(quote[1], i)}</em>
            ) : (
              inline(line, i)
            )}
          </span>
        );
      })}
    </>
  );
}
