import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

type MarkdownProps = {
  children: string;
  onOpenPaper?: (paperId: string) => void;
  onOpenNote?: (folder: string, fileName: string) => void;
  onOpenExternal?: (url: string) => void;
  className?: string;
};

// react-markdown drops unknown protocols by default; keep our internal rh:// links.
function urlTransform(url: string): string {
  return url.startsWith("rh://") ? url : defaultUrlTransform(url);
}

export function Markdown({ children, onOpenPaper, onOpenNote, onOpenExternal, className = "prose" }: MarkdownProps) {
  return (
    <div className={className}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        urlTransform={urlTransform}
        components={{
          a: ({ href, children: linkChildren }) => {
            const value = href ?? "";
            if (value.startsWith("rh://paper/")) {
              const paperId = value.slice("rh://paper/".length);
              return (
                <button className="internal-link" onClick={() => onOpenPaper?.(paperId)}>
                  {linkChildren}
                </button>
              );
            }
            const noteMatch = value.match(/^rh:\/\/note\/([^/]+)\/(.+)$/);
            if (noteMatch) {
              return (
                <button
                  className="internal-link"
                  onClick={() => onOpenNote?.(decodeURIComponent(noteMatch[1]), decodeURIComponent(noteMatch[2]))}
                >
                  {linkChildren}
                </button>
              );
            }
            return (
              <a
                href={value}
                onClick={(event) => {
                  event.preventDefault();
                  if (value) onOpenExternal?.(value);
                }}
              >
                {linkChildren}
              </a>
            );
          }
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
