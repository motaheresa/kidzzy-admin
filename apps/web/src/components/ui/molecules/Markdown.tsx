import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils';

/**
 * Renders markdown (SCRUM-90): the session evaluation reports. The ONLY component that renders
 * markdown. GitHub-flavoured (tables, lists, strikethrough) through remark-gfm. Raw HTML is never
 * rendered: react-markdown shows it as text unless rehype-raw is added, and it is not, so a report
 * cannot inject a script or markup. Links open in a new tab without a handle on the app.
 */
/** react-markdown passes its syntax-tree node to every component; it is not a DOM attribute. */
function withoutNode<P extends { node?: unknown }>(props: P): Omit<P, 'node'> {
  const rest = { ...props };
  delete rest.node;
  return rest;
}

const COMPONENTS: Components = {
  h1: (props) => <h2 className="font-display text-xl font-bold" {...withoutNode(props)} />,
  h2: (props) => <h3 className="text-lg font-semibold" {...withoutNode(props)} />,
  h3: (props) => <h4 className="text-base font-semibold" {...withoutNode(props)} />,
  h4: (props) => <h5 className="text-sm font-semibold" {...withoutNode(props)} />,
  p: (props) => <p className="leading-7" {...withoutNode(props)} />,
  ul: (props) => <ul className="list-disc ps-6" {...withoutNode(props)} />,
  ol: (props) => <ol className="list-decimal ps-6" {...withoutNode(props)} />,
  a: (props) => (
    <a
      {...withoutNode(props)}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary underline underline-offset-4 wrap-anywhere"
    />
  ),
  blockquote: (props) => (
    <blockquote
      className="border-s-4 border-border ps-4 text-muted-foreground"
      {...withoutNode(props)}
    />
  ),
  code: (props) => (
    <code className="rounded bg-muted px-1 font-mono text-sm" dir="ltr" {...withoutNode(props)} />
  ),
  table: (props) => (
    <div className="max-w-full overflow-x-auto">
      <table className="w-full border-collapse text-sm" {...withoutNode(props)} />
    </div>
  ),
  th: (props) => (
    <th
      className="border border-border bg-muted px-3 py-2 text-start font-semibold"
      {...withoutNode(props)}
    />
  ),
  td: (props) => (
    <td className="border border-border px-3 py-2 align-top" {...withoutNode(props)} />
  ),
  img: () => null,
};

export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-3 wrap-break-word', className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
