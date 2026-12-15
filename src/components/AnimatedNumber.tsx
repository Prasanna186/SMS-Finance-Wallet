import React, { useEffect, useRef, useState } from 'react';
import { formatInrFromPaise } from '../lib/format.ts';

interface AnimatedInrProps {
  paise: number;
  hideBalances?: boolean;
  showSign?: boolean;
  className?: string;
}

export const AnimatedInr: React.FC<AnimatedInrProps> = ({
  paise,
  hideBalances = false,
  showSign = false,
  className = '',
}) => {
  const [displayPaise, setDisplayPaise] = useState(paise);
  const prevRef = useRef(paise);

  useEffect(() => {
    const startVal = prevRef.current;
    const endVal = paise;
    if (startVal === endVal) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplayPaise(endVal);
      prevRef.current = endVal;
      return;
    }

    let frameId = 0;
    const duration = 420;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(startVal + (endVal - startVal) * eased);
      setDisplayPaise(next);
      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        prevRef.current = endVal;
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frameId);
      prevRef.current = endVal;
    };
  }, [paise]);

  return (
    <span className={`font-mono-num ${className}`}>
      {formatInrFromPaise(displayPaise, hideBalances, showSign)}
    </span>
  );
};

interface AnimatedPercentProps {
  value: number;
  suffix?: string;
  className?: string;
}

export const AnimatedPercent: React.FC<AnimatedPercentProps> = ({
  value,
  suffix = '%',
  className = '',
}) => {
  const [displayVal, setDisplayVal] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const startVal = prevRef.current;
    const endVal = value;
    if (startVal === endVal) return;

    let frameId = 0;
    const duration = 380;
    const startTime = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayVal(Math.round(startVal + (endVal - startVal) * eased));
      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        prevRef.current = endVal;
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frameId);
      prevRef.current = endVal;
    };
  }, [value]);

  return (
    <span className={`font-mono-num ${className}`}>
      {displayVal}
      {suffix}
    </span>
  );
};
