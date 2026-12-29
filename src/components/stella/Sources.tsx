import type { CSSProperties } from "react";
import { Globe } from "lucide-react";

import { sourceHost, type Source } from "@/lib/stella/sources";

/** The web pages behind a reply, as numbered links that open in a new tab. */
export function MessageSources({ items }: { items: Source[] }) {
  if (items.length === 0) return null;
  return (
    <nav className="stella-sources" aria-label="Sources for this reply">
      <span className="stella-sources-label">
        <Globe className="size-3" aria-hidden />
        Sources
      </span>
      {items.map((source, index) => {
        const host = sourceHost(source.url);
        return (
          <a
            key={source.url}
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            title={host && host !== source.title ? `${source.title} · ${host}` : source.title}
            className="stella-source"
            style={{ "--i": index } as CSSProperties}
          >
            <span className="stella-source-n" aria-hidden>
              {index + 1}
            </span>
            <span className="stella-source-title">{source.title}</span>
          </a>
        );
      })}
    </nav>
  );
}
