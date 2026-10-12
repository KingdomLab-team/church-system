import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function SermonNotesView({ markdown }: { markdown: string }) {
  return (
    <div className="prose prose-sm max-w-none prose-headings:font-display prose-headings:text-primary prose-h1:text-3xl prose-h2:text-2xl prose-h3:text-lg prose-a:text-gold prose-strong:text-primary dark:prose-invert">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{markdown}</ReactMarkdown>
    </div>
  );
}
