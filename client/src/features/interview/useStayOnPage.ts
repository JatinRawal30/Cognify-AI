import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router';

// While `locked`, the page can't be left: in-app links and the browser's Back/Forward are refused,
// and closing the tab or typing another address asks first (browsers only allow a prompt there).
// Changes to the same page, such as dropping ?level= after starting, are let through.
// Returns true for a few seconds after a refusal, so the page can say why nothing happened.
export function useStayOnPage(locked: boolean) {
  const [refused, setRefused] = useState(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    const block = locked && nextLocation.pathname !== currentLocation.pathname;
    if (block) setRefused(true);
    return block;
  });

  // refuse outright: stay put rather than ask
  useEffect(() => {
    if (blocker.state === 'blocked') blocker.reset();
  }, [blocker]);

  useEffect(() => {
    if (!refused) return;
    const timer = setTimeout(() => setRefused(false), 4000);
    return () => clearTimeout(timer);
  }, [refused]);

  useEffect(() => {
    if (!locked) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [locked]);

  return refused;
}
