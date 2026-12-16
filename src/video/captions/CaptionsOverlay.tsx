import React, { useMemo } from 'react';
import type { CaptionStyleId, WordTiming } from '../../shared/types';
import { INK_COLOR } from '../handdrawn/roughUtils';

interface CaptionChunk {
  words: WordTiming[];
  startSec: number;
  endSec: number;
}

function groupWordsIntoChunks(words: WordTiming[], maxWordsPerChunk = 4): CaptionChunk[] {
  const chunks: CaptionChunk[] = [];
  let current: WordTiming[] = [];
  let charCount = 0;

  for (const w of words) {
    const projectedChars = charCount + w.word.length + (current.length > 0 ? 1 : 0);
    const shouldBreak =
      current.length >= maxWordsPerChunk ||
      (current.length >= 2 && projectedChars > 24);

    if (shouldBreak && current.length > 0) {
      chunks.push({
        words: current,
        startSec: current[0].startSec,
        endSec: current[current.length - 1].endSec,
      });
      current = [];
      charCount = 0;
    }

    current.push(w);
    charCount += w.word.length + 1;

    if (/[.!?]$/.test(w.word) && current.length >= 2) {
      chunks.push({
        words: current,
        startSec: current[0].startSec,
        endSec: current[current.length - 1].endSec,
      });
      current = [];
      charCount = 0;
    }
  }

  if (current.length > 0) {
    chunks.push({
      words: current,
      startSec: current[0].startSec,
      endSec: current[current.length - 1].endSec,
    });
  }

  return chunks;
}

export const CaptionsOverlay: React.FC<{
  words: WordTiming[];
  localSec: number;
  captionStyle?: CaptionStyleId;
}> = ({ words, localSec, captionStyle = 'notebook-pill' }) => {
  const chunks = useMemo(() => groupWordsIntoChunks(words, 4), [words]);

  if (chunks.length === 0) return null;

  let activeChunk = chunks.find(
    (c, idx) =>
      localSec >= (idx === 0 ? 0 : c.startSec - 0.04) &&
      localSec <= (idx === chunks.length - 1 ? c.endSec + 0.7 : chunks[idx + 1].startSec - 0.04)
  );
  if (!activeChunk && localSec <= chunks[chunks.length - 1].endSec + 0.7) {
    activeChunk = chunks[chunks.length - 1];
  }
  if (!activeChunk) return null;

  const isBoldShorts = captionStyle === 'bold-shorts';
  const isMinimalDark = captionStyle === 'minimal-dark';

  const containerStyle: React.CSSProperties = isBoldShorts
    ? {
        padding: '10px 20px',
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'center',
        gap: '8px 16px',
        maxWidth: 960,
      }
    : isMinimalDark
      ? {
          backgroundColor: 'rgba(24, 27, 36, 0.92)',
          border: '3px solid rgba(255, 255, 255, 0.14)',
          borderRadius: 24,
          padding: '16px 28px',
          boxShadow: '0 10px 28px rgba(0, 0, 0, 0.28)',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'center',
          gap: '8px 14px',
          maxWidth: 940,
        }
      : {
          backgroundColor: 'rgba(255, 252, 244, 0.95)',
          border: `4px solid ${INK_COLOR}`,
          borderRadius: 28,
          padding: '18px 30px',
          boxShadow: `6px 7px 0px ${INK_COLOR}`,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'center',
          gap: '8px 14px',
          maxWidth: 940,
        };

  return (
    <div
      style={{
        position: 'absolute',
        left: 56,
        right: 56,
        bottom: 185,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      <div style={containerStyle}>
        {activeChunk.words.map((item, idx) => {
          const nextWord = activeChunk!.words[idx + 1];
          const upperBound = nextWord ? nextWord.startSec : item.endSec + 0.08;
          const isActive = localSec >= item.startSec && localSec < upperBound;
          const isSpoken = localSec >= upperBound;

          if (isBoldShorts) {
            return (
              <span
                key={`${item.word}_${idx}`}
                style={{
                  fontFamily: "'Fredoka', system-ui, sans-serif",
                  fontSize: 58,
                  fontWeight: 700,
                  lineHeight: 1.18,
                  color: isActive ? '#FFE066' : isSpoken ? '#FFFFFF' : '#E2E8F0',
                  WebkitTextStroke: '3px #181A22',
                  paintOrder: 'stroke fill',
                  textShadow: '0 5px 0 #181A22',
                  transform: isActive ? 'scale(1.13) rotate(-1.5deg)' : 'scale(1)',
                  transition: 'transform 80ms ease-out',
                  display: 'inline-block',
                }}
              >
                {item.word}
              </span>
            );
          }

          if (isMinimalDark) {
            return (
              <span
                key={`${item.word}_${idx}`}
                style={{
                  fontFamily: "'Fredoka', system-ui, sans-serif",
                  fontSize: 46,
                  fontWeight: 700,
                  lineHeight: 1.22,
                  color: isActive ? '#14161C' : isSpoken ? '#F8FAFC' : '#94A3B8',
                  backgroundColor: isActive ? '#5EEAD4' : 'transparent',
                  padding: isActive ? '2px 12px' : '2px 4px',
                  borderRadius: 12,
                  transform: isActive ? 'scale(1.07)' : 'scale(1)',
                  transition: 'transform 80ms ease-out',
                  display: 'inline-block',
                }}
              >
                {item.word}
              </span>
            );
          }

          return (
            <span
              key={`${item.word}_${idx}`}
              style={{
                fontFamily: "'Fredoka', 'Patrick Hand', system-ui, sans-serif",
                fontSize: 48,
                fontWeight: 700,
                lineHeight: 1.22,
                color: isActive ? '#14151C' : isSpoken ? '#3B3D4A' : '#6A6C7A',
                backgroundColor: isActive ? '#FFE066' : 'transparent',
                padding: isActive ? '2px 12px' : '2px 4px',
                borderRadius: 14,
                transform: isActive ? 'scale(1.09) rotate(-1deg)' : 'scale(1)',
                transition: 'transform 80ms ease-out',
                display: 'inline-block',
                letterSpacing: '0.2px',
              }}
            >
              {item.word}
            </span>
          );
        })}
      </div>
    </div>
  );
};
