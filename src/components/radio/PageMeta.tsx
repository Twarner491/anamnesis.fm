import { useStore } from '@nanostores/react';
import { useEffect, useRef } from 'react';
import { $currentTrack, $isPlaying } from '../../stores/player';

// The scrolling tab title. The tab icon is drawn by Globe.

export function PageMeta() {
  const currentTrack = useStore($currentTrack);
  const isPlaying = useStore($isPlaying);
  const titleIntervalRef = useRef<number | null>(null);
  const titleOffsetRef = useRef(0);

  // Scrolling title effect
  useEffect(() => {
    if (!isPlaying || !currentTrack?.title) {
      document.title = 'anamnesis.fm';
      if (titleIntervalRef.current) {
        clearInterval(titleIntervalRef.current);
        titleIntervalRef.current = null;
      }
      titleOffsetRef.current = 0;
      return;
    }

    const baseTitle = `anamnesis.fm - ${currentTrack.title}`;
    const paddedTitle = baseTitle + '   -   ';

    const updateTitle = () => {
      const displayTitle = paddedTitle.slice(titleOffsetRef.current) + paddedTitle.slice(0, titleOffsetRef.current);
      document.title = displayTitle.slice(0, 60);
      titleOffsetRef.current = (titleOffsetRef.current + 1) % paddedTitle.length;
    };

    updateTitle();
    titleIntervalRef.current = window.setInterval(updateTitle, 150);

    return () => {
      if (titleIntervalRef.current) {
        clearInterval(titleIntervalRef.current);
      }
    };
  }, [isPlaying, currentTrack?.title]);

  return null;
}
