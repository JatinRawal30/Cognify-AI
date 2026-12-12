import { domAnimation, LazyMotion } from 'motion/react';
import { useAuth } from '../auth/auth.context';
import { ClosingNote } from './ClosingNote';
import { DemoScreen } from './DemoScreen';
import { Hero } from './Hero';
import { HomeFooter } from './HomeFooter';
import { HomeNav } from './HomeNav';
import { HowItWorks } from './HowItWorks';
import { WhatYouGet } from './WhatYouGet';
import s from './home.module.css';

// public: anyone can see it. "Start an interview" goes to /dashboard, which asks for login if needed.
export default function HomePage() {
  const { user } = useAuth();
  return (
    // LazyMotion + the `m` components keep the animation code small; `strict` catches a stray full `motion` import
    <LazyMotion features={domAnimation} strict>
      <div className={s.page} data-theme="room">
        <HomeNav loggedIn={Boolean(user)} />
        <main>
          <Hero />
          <DemoScreen />
          <HowItWorks />
          <WhatYouGet />
          <ClosingNote />
        </main>
        <HomeFooter />
      </div>
    </LazyMotion>
  );
}
