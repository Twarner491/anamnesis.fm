import { useEffect, useRef, useState, type CSSProperties } from 'react';
import './ScrollingText.css';

const PIXELS_PER_SECOND = 40;

/**
 * A line of text that scrolls across, like a radio's display, when it's too long to fit
 * (otherwise it sits still). It measures itself whenever it appears or its space changes,
 * so it also works for a title that arrives after TUNING, or a radio that's resized.
 */
export function ScrollingText({ text, className = '', active = true }: { text: string; className?: string; active?: boolean }) {
  const box = useRef<HTMLSpanElement>(null);
  const first = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState(0); // the text's width when it doesn't fit, else 0

  useEffect(() => {
    const check = () => {
      const outer = box.current, inner = first.current;
      if (!outer || !inner) return;
      const needed = Math.ceil(inner.getBoundingClientRect().width); // the text's own width (inline, so not scrollWidth)
      setWidth(needed > outer.clientWidth + 1 ? needed : 0);
    };
    check();
    if (typeof ResizeObserver === 'undefined' || !box.current) return;
    const observer = new ResizeObserver(check);
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [text]);

  const scrolling = active && width > 0;
  const style = scrolling ? { '--scroll-seconds': `${Math.max(6, width / PIXELS_PER_SECOND)}s` } as CSSProperties : undefined;
  return (
    <span ref={box} className={`scrolling-text ${className} ${width ? 'overflows' : ''} ${scrolling ? 'scrolling' : ''}`} title={width ? text : undefined}>
      <span className="scrolling-text-track" style={style}>
        <span ref={first} className="scrolling-text-copy">{text}</span>
        {scrolling && <span className="scrolling-text-copy" aria-hidden="true">{text}</span>}
      </span>
    </span>
  );
}
