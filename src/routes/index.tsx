import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { confirmCode, getAuthStatus, sendCode, signOut, type AuthStatus } from '../api/auth';
import { getPeople, submitOnboarding, setConnection, type MatchPerson } from '../api/venn';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { motion, MotionConfig } from 'motion/react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, BadgeCheck, Check, ArrowLeft, BriefcaseBusiness, Flag, ShieldCheck, Smile, X, LockKeyhole, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Slider } from '@/components/ui/slider';
import collage from '@/assets/venn-collage.png';
import vennLogo from '@/assets/venn-logo.png';
import telephone from '@/assets/cutout-telephone.png';
import butterfly from '@/assets/cutout-butterfly.png';
import saturnHand from '@/assets/cutout-saturn-hand.png';
import earthGreen from '@/assets/earth-watercolor-green.png';
import earthYellow from '@/assets/earth-watercolor-yellow.png';

export const Route = createFileRoute('/')({
 head: () => ({ meta: [
  { title: 'Venn: Find your overlap' },
  { name: 'description', content: 'Find students you click with, for work or for life. A few taps, no essays, a little common ground.' },
  { property: 'og:title', content: 'Venn: Find your overlap' },
  { property: 'og:description', content: 'Student connections beyond the usual labels. Find your people in about a minute.' },
  { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
 ] }), loader: async () => { const [people, auth] = await Promise.all([getPeople(), getAuthStatus()]); return { people, auth }; }, component: Venn,
});

const prompts = [
 "What's something you've changed your mind about?",
 'What are you working on right now, and what part of it is annoying you?',
 'What could you talk about for an hour with zero preparation?',
];
// People, answers and match copy now live in the database (see src/db/seed.ts);
// the route loader fetches them via the getPeople server function.
type Person = MatchPerson;
const vibeScales: [left: string, right: string][] = [
 ['Night owl', 'Early bird'], ['Plan ahead', 'Go with the flow'], ['Small group', 'Big crowd'], ['Deep talks', 'Silly banter'], ['Cosy night in', 'Always out'],
];
const interestOptions = ['Coding', 'Film', 'Design', 'Music', 'Books', 'Startups', 'Hiking', 'Gaming', 'Cooking', 'Photography', 'Research', 'Art', 'Fitness', 'Theatre', 'Volunteering', 'Travel'];
const maxInterests = 5;
const shortPrompts = ['I could talk for an hour about…', 'Right now I’m working on…', 'Ask me about…', 'A green flag in a friend is…'];
const promptLimit = 140;
// Quick-profile details for the fictional people, keyed by name. Vibes run 0 (left label) to 100 (right label).
type Profile = { vibes: number[]; interests: string[]; prompt: string; reply: string };
const emptyProfile: Profile = { vibes: vibeScales.map(() => 50), interests: [], prompt: '', reply: '' };
const profiles: Record<string, Profile> = {
 'Arjun Mehta': { vibes: [15, 35, 25, 40, 30], interests: ['Coding', 'Startups', 'Gaming', 'Music'], prompt: 'I could talk for an hour about…', reply: 'Mechanical keyboards. I have a spreadsheet.' },
 'Cleo Rivera': { vibes: [20, 80, 65, 60, 75], interests: ['Film', 'Theatre', 'Art', 'Cooking'], prompt: 'Ask me about…', reply: 'Which fictional characters would survive a shift at a busy café.' },
 'Maya Chen': { vibes: [60, 40, 35, 30, 50], interests: ['Design', 'Art', 'Photography', 'Volunteering'], prompt: 'Right now I’m working on…', reply: 'Food pantry signs that are useful first and pretty second.' },
 'Theo Brooks': { vibes: [40, 20, 20, 45, 25], interests: ['Research', 'Gaming', 'Fitness', 'Books'], prompt: 'A green flag in a friend is…', reply: 'Sticking with a hard problem past the first hour.' },
 'Imani Okafor': { vibes: [35, 60, 65, 25, 65], interests: ['Music', 'Research', 'Books', 'Volunteering'], prompt: 'Ask me about…', reply: 'The playlist I made for walking to class slightly late.' },
 'Leo Park': { vibes: [55, 55, 50, 70, 55], interests: ['Coding', 'Startups', 'Hiking', 'Design'], prompt: 'Right now I’m working on…', reply: 'Fixing something with too much tape.' },
 'Sofia Alvarez': { vibes: [30, 45, 30, 20, 35], interests: ['Books', 'Film', 'Travel', 'Cooking'], prompt: 'Ask me about…', reply: 'The book I’ll lend you whether you asked or not.' },
 'Noah Williams': { vibes: [90, 65, 45, 75, 70], interests: ['Hiking', 'Photography', 'Research', 'Volunteering'], prompt: 'A green flag in a friend is…', reply: 'Waiting twenty minutes for a bird with me.' },
};
function profileOf(person: Person) { return profiles[person.name] ?? emptyProfile; }
function sharedInterests(person: Person, interests: string[]) { return profileOf(person).interests.filter(item => interests.includes(item)); }
// 60% work/personal fit, 30% closeness on the vibe sliders, 10% shared interests (three is full marks).
function compatibility(person: Person, blend: number, vibes: number[], interests: string[]) {
 const fit = person.work * (1 - blend / 100) + person.personal * blend / 100;
 const theirs = profileOf(person).vibes;
 const closeness = 100 - theirs.reduce((sum, value, i) => sum + Math.abs(value - (vibes[i] ?? 50)), 0) / theirs.length;
 return fit * .6 + closeness * .3 + Math.min(sharedInterests(person, interests).length, 3) / 3 * 10;
}
function TrustBadges() { return <div className="trust-badges"><span><BadgeCheck/>Verified student</span><span><ShieldCheck/>Profile checked</span></div>; }
function HighlightedAnswer({ text, phrase }: { text: string; phrase: string }) {
 const index = text.toLocaleLowerCase().indexOf(phrase.toLocaleLowerCase());
 if (index < 0) return <>{text}</>;
 return <>{text.slice(0, index)}<mark>{text.slice(index, index + phrase.length)}</mark>{text.slice(index + phrase.length)}</>;
}
// Collage artwork: every transparent PNG/JPG/WebP in src/assets/art/ is available
// by its file name (e.g. "red-daisy"). A cut whose file is missing is hidden.
const artFiles = import.meta.glob<string>('../assets/art/*.{png,jpg,jpeg,webp}', { eager: true, import: 'default' });
const artworks: Record<string, string | undefined> = { telephone, butterfly, saturn: saturnHand };
for (const [path, url] of Object.entries(artFiles)) artworks[path.replace(/^.*\//, '').replace(/\.\w+$/, '')] = url;
type Cut = [x: number, y: number, size: number, artwork: string, depth: number, rot: number];
const introSections: { line: ReactNode; tone: string; cuts: Cut[] }[] = [
 { line: <>Most apps sort you by <em>major.</em></>, tone: 'warm', cuts: [
  [10,17,230,'statue-hibiscus',1.2,-8],[33,11,95,'anatomical-heart',0.6,8],[55,9,75,'lightning-bolt',0.9,12],[76,13,125,'butterfly',1.5,14],
  [92,31,200,'statue-halo',0.9,8],[6,49,105,'red-daisy',0.8,-12],[31,36,70,'letter-o-1',0.25,-10],[68,64,95,'black-sunglasses',0.3,-8],
  [94,71,110,'tongue',1.1,-8],[14,85,170,'telephone',0.7,-8],[40,89,85,'moon',1.4,-14],[63,88,165,'saturn',1,15],[86,91,90,'letter-a',1.2,10] ] },
 { line: <>Venn looks at <em>how you like to spend time.</em></>, tone: 'cool', cuts: [
  [12,19,230,'hand-laurel',0.9,-6],[38,11,110,'classical-marble-profile',1.2,10],[62,13,75,'letter-e',1.1,-8],[87,18,150,'unicorn',0.8,8],
  [72,36,70,'mushroom',0.25,8],[28,64,80,'purple-mushrooms',0.25,-10],[6,58,105,'gas-mask',0.7,-10],[94,57,100,'stone-seal-figurine',0.9,12],
  [20,88,135,'zeppelin',1.3,-6],[50,90,100,'orange-fruit-branch',0.8,6],[81,87,80,'red-phone-booth',1.1,-6] ] },
 { line: <>A few taps. <em>No essays.</em></>, tone: 'calm', cuts: [
  [14,21,150,'closed-eyes',0.5,-5],[50,12,115,'orange-lily',0.5,6],[86,22,95,'ehret-butterfly',0.6,-12],[30,37,62,'letter-a',0.2,-8],
  [70,63,66,'letter-o-1',0.2,8],[7,62,120,'turban-lily',0.45,10],[93,64,110,'martynia',0.5,-10],[18,87,130,'songbird-branch',0.4,6],
  [50,90,135,'passion-flower',0.4,0],[82,86,85,'letter-e',0.5,-6] ] },
];
function Intro() {
 const root = useRef<HTMLDivElement>(null);
 const [visible, setVisible] = useState(true);
 useEffect(() => {
  const el = root.current; if (!el) return;
  const io = new IntersectionObserver(([entry]) => { if (entry) setVisible(entry.isIntersecting && entry.intersectionRatio > 0.15); }, { threshold: [0, 0.15, 0.5] });
  io.observe(el);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => io.disconnect();
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
   const items = [...el.querySelectorAll<HTMLElement>('[data-cut]')].flatMap(node => node.parentElement ? [{ node, section: node.parentElement, x: Number(node.dataset['x'] ?? 0), y: Number(node.dataset['y'] ?? 0), depth: Number(node.dataset['depth'] ?? 0), rot: Number(node.dataset['rot'] ?? 0), p: 0, mx: 0, my: 0, first: true, dx: 0, dy: 0, dragging: false, sx: 0, sy: 0 }] : []);
   const pointer = { x: -9999, y: -9999 };
   let raf = 0;
   const tick = () => {
    raf = 0; let moving = false; const vh = window.innerHeight; const rects = new Map<HTMLElement, DOMRect>();
    for (const item of items) {
     let r = rects.get(item.section); if (!r) { r = item.section.getBoundingClientRect(); rects.set(item.section, r); }
     const tp = Math.max(-1.5, Math.min(1.5, (r.top + r.height / 2 - vh / 2) / vh));
     let tx = 0, ty = 0;
     if (finePointer && !item.dragging) { const cx = r.left + r.width * item.x / 100, cy = r.top + r.height * item.y / 100; const dx = pointer.x - cx, dy = pointer.y - cy; const w = Math.max(0, 1 - Math.hypot(dx, dy) / 420); tx = Math.max(-1, Math.min(1, dx / 200)) * 7 * w * item.depth; ty = Math.max(-1, Math.min(1, dy / 200)) * 7 * w * item.depth; }
     const k = item.first ? 1 : 0.12; item.first = false;
     item.p += (tp - item.p) * k; item.mx += (tx - item.mx) * k; item.my += (ty - item.my) * k;
     if (Math.abs(tp - item.p) > 0.0004 || Math.abs(tx - item.mx) > 0.02 || Math.abs(ty - item.my) > 0.02) moving = true;
     if (!item.dragging && (item.dx || item.dy)) {
      item.dx *= 0.985; item.dy *= 0.985;
      if (Math.hypot(item.dx, item.dy) < 0.3) { item.dx = 0; item.dy = 0; } else moving = true;
     }
     const opacity = item.dragging || item.dx || item.dy ? 1 : Math.max(0, Math.min(1, 1.3 - Math.abs(item.p) * 1.5));
     item.node.style.transform = `translate3d(${(item.mx + item.dx).toFixed(2)}px, ${(item.p * -item.depth * 200 + item.my + item.dy).toFixed(2)}px, 0) rotate(${(item.rot + item.p * item.depth * 16 + item.mx * 0.3 + item.dx * 0.02).toFixed(2)}deg)`;
     item.node.style.opacity = opacity.toFixed(3);
     item.node.style.zIndex = item.dragging || item.dx || item.dy ? '5' : '';
    }
    if (moving) raf = requestAnimationFrame(tick);
   };
   const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
   const onPointer = (event: PointerEvent) => { if (event.pointerType !== 'mouse') return; pointer.x = event.clientX; pointer.y = event.clientY; kick(); };
   let active: (typeof items)[number] | null = null;
   const onDown = (event: PointerEvent) => {
    const node = (event.target as HTMLElement).closest<HTMLElement>('[data-cut]');
    const item = items.find(it => it.node === node); if (!item) return;
    event.preventDefault(); active = item; item.dragging = true;
    item.sx = event.clientX - item.dx; item.sy = event.clientY - item.dy;
    try { item.node.setPointerCapture(event.pointerId); } catch { /* a pointer the browser no longer tracks simply isn't captured. */ }
    item.node.dataset['dragging'] = 'true'; kick();
   };
   const onMove = (event: PointerEvent) => { if (!active) return; active.dx = event.clientX - active.sx; active.dy = event.clientY - active.sy; kick(); };
   const onUp = () => { if (!active) return; active.dragging = false; delete active.node.dataset['dragging']; active = null; kick(); };
   el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove); el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp);
   window.addEventListener('scroll', kick, { passive: true }); window.addEventListener('resize', kick);
   if (finePointer) window.addEventListener('pointermove', onPointer, { passive: true });
   kick();
   return () => { io.disconnect(); cancelAnimationFrame(raf); el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerup', onUp); el.removeEventListener('pointercancel', onUp); window.removeEventListener('scroll', kick); window.removeEventListener('resize', kick); window.removeEventListener('pointermove', onPointer); };
 }, []);
 return <div ref={root} className="intro-stack">
  {introSections.map((section, i) => <section key={i} className={`intro-section tone-${section.tone}`}>
   {section.cuts.filter(([, , , artwork]) => artworks[artwork]).map(([x, y, size, artwork, depth, rot], j) => <span key={j} aria-hidden="true" data-cut="" data-x={x} data-y={y} data-depth={depth} data-rot={rot} data-near={x > 24 && x < 76 && y > 28 && y < 72 ? '' : undefined} className="cutout artwork-cutout" style={{ left: `${x}%`, top: `${y}%`, '--s': size, '--fd': `${7 + ((i * 7 + j * 3) % 6)}s`, '--fdel': `${-(j * 1.3).toFixed(1)}s`, '--fx': `${4 + (j % 3) * 3}px`, '--fy': `${6 + (j % 4) * 2}px`, '--fr': `${1.5 + (j % 3)}deg`, transform: `rotate(${rot}deg)` } as CSSProperties}><img src={artworks[artwork]} alt="" width={768} height={768} loading={i === 0 ? 'eager' : 'lazy'} draggable={false}/></span>)}
   <p className="intro-line">{section.line}</p>
  </section>)}
  {visible && <a href="#questionnaire" className="skip-intro" onClick={event => { event.preventDefault(); document.getElementById('questionnaire')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }}>Skip intro <ArrowRight className="size-3"/></a>}
 </div>;
}
function EarthDivider({ index }: { index: number }) {
 const root = useRef<HTMLDivElement>(null);
 useEffect(() => {
  const el = root.current;
  if (!el) return;
  const orbiters = [...el.querySelectorAll<HTMLElement>('.earth-orbiter')];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0, progress: number | undefined;
  const tick = () => {
   raf = 0;
   const rect = el.getBoundingClientRect();
   const target = (window.innerHeight / 2 - rect.top - rect.height / 2) / window.innerHeight;
   progress = progress === undefined || reduced.matches ? target : progress + (target - progress) * 0.14;
   if (Math.abs(target - progress) < 0.0001) progress = target;
   const settledProgress = progress;
   const angle = reduced.matches ? Math.PI / 2 + 0.14 : settledProgress * Math.PI * 2 + index * 1.4;
   const radius = Math.max(0, rect.width / 2 - 36);
   orbiters.forEach((orbiter, i) => {
    const phase = angle + i * (Math.PI - 0.28);
    const depth = Math.sin(phase);
    orbiter.style.transform = `translate3d(${(Math.cos(phase) * radius).toFixed(2)}px, ${(depth * 15).toFixed(2)}px, 0)`;
    orbiter.style.zIndex = depth >= 0 ? '3' : '1';
    const image = orbiter.querySelector('img');
    if (image) image.style.transform = `rotate(${(reduced.matches ? i * 25 - 12 : settledProgress * (i === 0 ? 300 : -260) + i * 25 - 12).toFixed(2)}deg)`;
   });
   if (!reduced.matches && progress !== target) raf = requestAnimationFrame(tick);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', kick);
  reduced.addEventListener('change', kick);
  kick();
  return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', kick); window.removeEventListener('resize', kick); reduced.removeEventListener('change', kick); };
 }, [index]);
 return <div ref={root} className={`earth-divider earth-divider-${index}`} aria-hidden="true">
  <svg className="earth-orbit-doodle" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none">
   <ellipse cx="50" cy="50" rx="50" ry="15" vectorEffect="non-scaling-stroke"/>
  </svg>
  {[earthGreen, earthYellow].map((src, i) => <span key={src} className={`earth-orbiter earth-orbiter-${i}`}><img src={src} alt="" width={768} height={768} loading="lazy" draggable={false}/></span>)}
 </div>;
}
function PromptCutout({ index }: { index: number }) {
 const ref = useRef<HTMLSpanElement>(null);
 const [open, setOpen] = useState(index === 0);
 useEffect(() => {
  if (index === 0 || !ref.current) return;
  const io = new IntersectionObserver(([entry]) => { if (entry?.isIntersecting) { setOpen(true); io.disconnect(); } }, { threshold: 1, rootMargin: '0px 0px -15% 0px' });
  io.observe(ref.current); return () => io.disconnect();
 }, [index]);
 const src = [artworks['red-daisy'], artworks['butterfly'], artworks['orange-fruit-branch']][index];
 return <span ref={ref} aria-hidden="true" className="prompt-cutout" data-open={open}>{src && <img src={src} alt="" width={768} height={768} loading="lazy" draggable={false}/>}</span>;
}
const activities = ['Parties & nights out', 'Study sessions', 'Jogging', 'Climbing', 'Career fairs', 'Research & academic expos'];
const activityLevels = ['Not really', 'A little curious', 'Could be fun', 'Count me in'];
const activityYeses = ["i'm down for it", 'so down!', 'totally!', 'like, absolutely', 'yes a hundred times', 'in a heartbeat'];
function useCrayonSound() {
 const audio = useRef<{ context: AudioContext; source: AudioBufferSourceNode; gain: GainNode } | null>(null);
 const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
 const stop = () => {
  if (timer.current !== null) clearTimeout(timer.current);
  timer.current = null;
  const current = audio.current;
  if (current) current.gain.gain.setTargetAtTime(0, current.context.currentTime, .015);
 };
 const start = () => {
  try {
   if (!audio.current) {
    const context = new AudioContext();
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const samples = buffer.getChannelData(0);
    let previous = 0;
    for (let i = 0; i < samples.length; i++) {
     previous = (previous + (Math.random() * 2 - 1) * .12) / 1.12;
     samples[i] = previous * 3;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = 1600; filter.Q.value = .65;
    const gain = context.createGain(); gain.gain.value = 0;
    source.connect(filter); filter.connect(gain); gain.connect(context.destination);
    source.start();
    audio.current = { context, source, gain };
   }
   void audio.current.context.resume().catch(() => {});
  } catch { /* Audio is optional on browsers without Web Audio support. */ }
 };
 const draw = () => {
  const current = audio.current;
  if (!current) return;
  if (timer.current !== null) clearTimeout(timer.current);
  current.gain.gain.setTargetAtTime(.12, current.context.currentTime, .012);
  timer.current = setTimeout(stop, 65);
 };
 useEffect(() => () => {
  if (timer.current !== null) clearTimeout(timer.current);
  const current = audio.current;
  if (current) { current.source.stop(); void current.context.close(); }
 }, []);
 return { start, draw, stop };
}
function ActivityScale({ name, index, value, onChange }: { name: string; index: number; value: number | null; onChange: (value: number | null) => void }) {
 const [preview, setPreview] = useState<number | null>(null);
 const previewRef = useRef<number | null>(null);
 const dragging = useRef(false);
 const lastX = useRef<number | null>(null);
 const sound = useCrayonSound();
 const level = preview ?? value ?? 0;
 const yes = activityYeses[index] ?? "i'm down for it";
 const levels = [...activityLevels, yes];
 const vineId = `activity-vine-${index}`;
 const showPreview = (next: number | null) => { previewRef.current = next; setPreview(next); };
 const levelAt = (clientX: number, node: HTMLElement) => { const rect = node.getBoundingClientRect(); return Math.max(0, Math.min(4, (clientX - rect.left) / rect.width * 4)); };
 const commit = () => { dragging.current = false; sound.stop(); const chosen = previewRef.current; showPreview(null); if (chosen !== null) onChange(Math.max(0, Math.min(4, Math.round(chosen)))); };
 return <div className={`activity-row activity-tone-${index % 3}`}>
  <div className="activity-title"><label id={`activity-${index}`}>{name}</label><span>{value === null ? '—' : levels[value]}</span></div>
  <div className="activity-wave" data-chosen={value !== null || preview !== null} data-tracking={preview !== null} style={{ '--level': level / 4 } as CSSProperties} onPointerDown={event => {
   if (event.pointerType === 'mouse' && event.button !== 0) return;
   try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* a pointer the browser no longer tracks simply isn't captured. */ }
   dragging.current = true; lastX.current = event.clientX; sound.start();
   showPreview(levelAt(event.clientX, event.currentTarget));
  }} onPointerMove={event => {
   if (dragging.current) {
    if (lastX.current !== event.clientX) sound.draw();
    lastX.current = event.clientX;
    showPreview(levelAt(event.clientX, event.currentTarget));
    return;
   }
   if (event.pointerType !== 'mouse' || event.buttons) return;
   showPreview(levelAt(event.clientX, event.currentTarget));
  }} onPointerUp={commit} onPointerCancel={commit} onPointerLeave={() => { if (!dragging.current) showPreview(null); sound.stop(); }}>
   <svg aria-hidden="true" className="activity-vines" viewBox="0 0 400 64" preserveAspectRatio="none" fill="none">
    <defs>
     <g id={vineId}><path d="M0 32 C25 5 50 59 75 32 S125 5 150 32 S200 59 225 32 S275 5 300 32 S350 59 375 32 L400 32"/><path d="M0 32 C25 56 50 8 75 32 S125 56 150 32 S200 8 225 32 S275 56 300 32 S350 8 375 32 L400 32"/><path d="M38 32 Q42 17 32 12 M112 32 Q115 47 127 51 M188 32 Q190 17 203 13 M262 32 Q268 48 277 51 M337 32 Q343 18 353 13"/></g>
    </defs>
    <use href={`#${vineId}`} className="activity-vine-base"/>
    <g className="activity-vine-light">
     <use href={`#${vineId}`} className="activity-crayon-depth" transform="translate(0 1.5)"/>
     <use href={`#${vineId}`} className="activity-crayon-pigment"/>
     <use href={`#${vineId}`} className="activity-crayon-highlight" transform="translate(0 -.8)"/>
    </g>
   </svg>
   <div className="activity-stops" aria-hidden="true">{levels.map((label, stop) => <span key={label} data-lit={(value !== null || preview !== null) && stop <= level}/>)}</div>
   <Slider className="activity-slider" min={0} max={4} step={.01} value={[level]} thumbProps={{ 'aria-labelledby': `activity-${index}`, 'aria-valuetext': preview !== null ? levels[Math.round(level)] : value === null ? 'Not chosen' : levels[value] }} onValueChange={values => { const next = values[0]; if (next === undefined || !Number.isFinite(next)) return; if (dragging.current) { showPreview(next); return; } showPreview(null); const current = Math.round((value ?? 0) * 100); const moved = Math.round(next * 100); if (moved === current) return; onChange(moved > current ? Math.min(4, (value ?? 0) + 1) : Math.max(0, (value ?? 0) - 1)); }} onValueCommit={values => { const next = values[0]; if (next === undefined || !Number.isFinite(next)) return; showPreview(null); const rounded = Math.max(0, Math.min(4, Math.round(next))); if (rounded !== value) onChange(rounded); sound.stop(); }}/>
  </div>
  <div className="activity-endpoints"><span>Not really</span><span>{yes}</span></div>
  {value !== null && <Button variant="link" type="button" className="activity-clear" onClick={() => { showPreview(null); onChange(null); }} aria-label={`Clear ${name}`}>Clear</Button>}
 </div>;
}
const sendProblems = {
 'not-college': 'Use your college address, like you@college.edu or you@college.ac.in.',
 wait: 'We just sent a code. Give it a minute before asking for another.',
 'too-many': 'That’s a lot of codes. Try again in an hour.',
 'daily-limit': 'We’ve sent all of today’s codes. Please try again tomorrow.',
 'send-failed': 'We couldn’t send the email. Please try again.',
 off: 'Email verification isn’t available right now.',
};
const codeProblems = { wrong: 'That code doesn’t match. Check it and try again.', expired: 'That code no longer works. Ask for a new one.' };
function VerifyPanel({ auth, onChange }: { auth: AuthStatus; onChange: () => Promise<void> }) {
 const [email, setEmail] = useState('');
 const [code, setCode] = useState('');
 const [step, setStep] = useState<'email' | 'code'>('email');
 const [wait, setWait] = useState(0);
 const [busy, setBusy] = useState(false);
 const [message, setMessage] = useState('');
 useEffect(() => { if (wait <= 0) return; const timer = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(timer); }, [wait]);
 async function run(action: () => Promise<void>) {
  if (busy) return;
  setBusy(true); setMessage('');
  try { await action(); } catch (error) { console.error('Email verification failed', error); setMessage('Something went wrong. Please try again.'); }
  setBusy(false);
 }
 const send = () => run(async () => {
  const result = await sendCode({ data: { email } });
  if (result !== 'sent' && result !== 'wait') { setMessage(sendProblems[result]); return; }
  setStep('code'); setCode(''); setWait(60);
  setMessage(result === 'wait' ? sendProblems.wait : '');
 });
 const confirm = () => run(async () => {
  const result = await confirmCode({ data: { email, code } });
  if (!result.ok) { setMessage(codeProblems[result.reason]); return; }
  await onChange(); setStep('email'); setCode('');
 });
 const onEnter = (action: () => void) => (event: KeyboardEvent) => { if (event.key === 'Enter') { event.preventDefault(); action(); } };
 return <section id="verify" className="quick-section trust-panel" aria-labelledby="verify-heading">
  <h2 id="verify-heading">Real students <em>only.</em></h2>
  {!auth.enabled ? <p>Soon you’ll confirm your college email with a quick code. It isn’t switched on yet, so feel free to look around.</p>
  : auth.email ? <><p className="verified-line"><BadgeCheck/>You’re verified as {auth.email}</p><Button type="button" variant="link" className="h-auto p-0 text-xs" disabled={busy} onClick={() => run(async () => { await signOut(); await onChange(); })}>Sign out or use another email</Button></>
  : step === 'email' ? <><p>Enter your college email and we’ll send you a 6-digit code. There’s no approval queue.</p>
   <div className="verify-row"><Input type="text" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} aria-label="College email" placeholder="you@college.edu" value={email} onChange={event => setEmail(event.target.value)} onKeyDown={onEnter(send)}/><Button type="button" variant="connect" disabled={busy || !email.trim()} onClick={send}>{busy ? 'Sending…' : 'Send code'}</Button></div></>
  : <><p>We sent a code to <strong>{email.trim()}</strong>. It usually arrives in seconds. If you don’t see it, check spam.</p>
   <div className="verify-row"><Input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="code-input" aria-label="6-digit code" placeholder="000000" value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} onKeyDown={onEnter(confirm)}/><Button type="button" variant="connect" disabled={busy || code.length !== 6} onClick={confirm}>{busy ? 'Checking…' : 'Confirm'}</Button></div>
   <div className="verify-links"><Button type="button" variant="link" className="h-auto p-0 text-xs" disabled={busy || wait > 0} onClick={send}>{wait > 0 ? `Send again in ${wait}s` : 'Send again'}</Button><Button type="button" variant="link" className="h-auto p-0 text-xs" disabled={busy} onClick={() => { setStep('email'); setMessage(''); }}>Change email</Button></div></>}
  <div className="helper-row"><span role="status">{message || (auth.enabled && !auth.email ? 'We save your email to prove you’re a student. It never shows on your profile.' : '')}</span></div>
 </section>;
}
function Venn() {
 const { people, auth } = Route.useLoaderData();
 const router = useRouter();
 const [saving, setSaving] = useState(false);
 const [saveProblem, setSaveProblem] = useState('');
 const [screen, setScreen] = useState<'onboarding' | 'matches'>('onboarding');
 const [vibes, setVibes] = useState(emptyProfile.vibes);
 const [interests, setInterests] = useState<string[]>([]);
 const [promptIndex, setPromptIndex] = useState(0);
 const [reply, setReply] = useState('');
 const [hidden, setHidden] = useState<number[]>([]);
 const [blend, setBlend] = useState(50);
 const [sent, setSent] = useState<number[]>([]);
 const [selected, setSelected] = useState<Person | null>(null);
 const [submissionId, setSubmissionId] = useState<number | null>(null);
 const [activityPreferences, setActivityPreferences] = useState<(number | null)[]>(activities.map(() => null));
 const score = (person: Person) => Math.round(compatibility(person, blend, vibes, interests));
 const ranked = useMemo(() => people.filter(person => !hidden.includes(person.id)).sort((a, b) => compatibility(b, blend, vibes, interests) - compatibility(a, blend, vibes, interests) || a.id - b.id), [people, blend, vibes, interests, hidden]);
 const verified = !auth.enabled || auth.email !== null;
 const complete = interests.length > 0 && verified;
 function toggleInterest(item: string) { setInterests(previous => previous.includes(item) ? previous.filter(other => other !== item) : previous.length < maxInterests ? [...previous, item] : previous); }
 // Optimistic toggle: flip the UI immediately, persist in the background. A
 // failed write is logged, not surfaced — this is a connect request, not a payment.
 function toggleRequest(id: number) {
  if (auth.enabled && !auth.hasProfile) {
   setSelected(null); setScreen('onboarding');
   setSaveProblem('Finish your profile and verify your college email to connect with people.');
   requestAnimationFrame(() => document.getElementById(auth.email ? 'questionnaire' : 'verify')?.scrollIntoView({ block: auth.email ? 'start' : 'center' }));
   return;
  }
  const nextActive = !sent.includes(id);
  setSent(previous => nextActive ? [...previous, id] : previous.filter(item => item !== id));
  void setConnection({ data: { submissionId, personId: id, active: nextActive } }).catch(error => console.error('Failed to save connection request', error));
 }
 // Save the quick profile, then reveal matches. While verification is off this is an
 // open demo, so a failed save still shows them.
 async function submitAnswers() {
  setSaving(true); setSaveProblem('');
  try {
   const result = await submitOnboarding({ data: { blend, activityPreferences, vibes, interests, prompt: shortPrompts[promptIndex] ?? '', reply } });
   setSubmissionId(result.submissionId);
   if (auth.enabled) await router.invalidate();
   showMatches();
  } catch (error) {
   console.error('Failed to save onboarding', error);
   if (auth.enabled) { setSaveProblem('We couldn’t save your profile. Please try again.'); await router.invalidate(); } else showMatches();
  }
  setSaving(false);
 }
 function showMatches() { setScreen('matches'); window.scrollTo({ top: 0 }); }
 return <MotionConfig reducedMotion="user"><div className="venn-app">
  <header className="site-header"><div className="brand" aria-label="Venn"><img className="logo-mark" src={vennLogo} alt="" width={816} height={816} aria-hidden="true"/><span className="brand-word">venn</span></div><span className="header-note">A little common ground.</span></header>
  <main className={`main-content ${screen === 'onboarding' ? 'onboarding' : ''}`}>
   {screen === 'onboarding' ? <>
    <Intro/>
    <div id="questionnaire" className="questionnaire">
    <div className="step-strip"><span className="current"><b className="step-number">1</b> Your vibe</span><i className="step-divider"/><span><b className="step-number">2</b> Your people</span></div>
    <div className="intro"><p className="questionnaire-kicker">Not another introduction</p><h1 className="page-heading">A little more <em>you.</em><br/>A little less small talk.</h1><p className="intro-copy">Slide, tap, done. It takes about a minute. <br/>Writing is optional.</p></div>
    <form onSubmit={event => { event.preventDefault(); if (complete && !saving) void submitAnswers(); }}>
     <section className="quick-section" aria-labelledby="vibe-heading">
      <div className="activity-section-heading"><h2 id="vibe-heading">What’s your <em>vibe?</em></h2><PromptCutout index={0}/></div>
      {vibeScales.map(([left, right], index) => <div className="vibe-row" key={left}><div className="vibe-ends"><span>{left}</span><span>{right}</span></div><Slider className="connection-slider" min={0} max={100} step={1} value={[vibes[index] ?? 50]} thumbProps={{ 'aria-label': `${left} to ${right}` }} onValueChange={values => setVibes(previous => previous.map((item, i) => i === index ? values[0] ?? 50 : item))}/></div>)}
     </section>
     <EarthDivider index={1}/>
     <section className="quick-section" aria-labelledby="interests-heading">
      <div className="activity-section-heading"><h2 id="interests-heading">Pick what you’re <em>into.</em></h2><span aria-live="polite">{interests.length} of {maxInterests}</span></div>
      <div className="chip-list">{interestOptions.map(item => { const on = interests.includes(item); return <Button key={item} type="button" variant="chip" aria-pressed={on} disabled={!on && interests.length >= maxInterests} onClick={() => toggleInterest(item)}>{item}</Button>; })}</div>
     </section>
     <EarthDivider index={2}/>
     <section className="activity-section" aria-labelledby="activities-heading">
      <div className="activity-section-heading"><h2 id="activities-heading">What are you <em>up for?</em></h2><span>Optional</span></div>
      <div className="activity-grid">{activities.map((name, index) => <ActivityScale key={name} name={name} index={index} value={activityPreferences[index] ?? null} onChange={value => setActivityPreferences(previous => previous.map((item, i) => i === index ? value : item))}/>)}</div>
     </section>
     <section className="quick-section" aria-labelledby="line-heading">
      <div className="activity-section-heading"><h2 id="line-heading">One line, <em>if you like.</em></h2><span>Optional</span></div>
      <div className="chip-list">{shortPrompts.map((prompt, index) => <Button key={prompt} type="button" variant="chip" aria-pressed={promptIndex === index} onClick={() => setPromptIndex(index)}>{prompt}</Button>)}</div>
      <Textarea className="answer-box short-answer" rows={2} maxLength={promptLimit} aria-label={shortPrompts[promptIndex]} placeholder={shortPrompts[promptIndex]} value={reply} onChange={event => setReply(event.target.value)}/>
      <div className="helper-row"><span>One sentence is plenty.</span><span>{reply.length}/{promptLimit}</span></div>
     </section>
     <VerifyPanel auth={auth} onChange={() => router.invalidate()}/>
     <div className="form-footer"><span className="small-note"><LockKeyhole className="size-3"/> <span role="status">{interests.length === 0 ? 'Pick at least one interest to continue.' : !verified ? 'Verify your college email to continue.' : saveProblem || 'Looking good.'}</span></span><Button variant="venn" type="submit" disabled={!complete || saving}>{saving ? 'Saving…' : 'Find my people'} <ArrowRight/></Button></div>
    </form>
     <div className="mt-5 text-right"><Button variant="link" className="h-auto p-0 text-xs text-muted-foreground" onClick={showMatches}>Explore the demo matches <ArrowRight className="size-3"/></Button></div>
     </div>
   </> : <>
    <div className="step-strip"><Button variant="ghost" className="h-auto p-0 text-xs" onClick={() => setScreen('onboarding')}><ArrowLeft className="size-3"/> Your vibe</Button><i className="step-divider"/><span className="current"><b className="step-number">2</b> Your people</span></div>
    <div className="matches-intro relative"><div><div className="eyebrow">Good things overlap</div><h1 className="page-heading">Find your <em>people.</em></h1><p className="intro-copy">Different stories. A little something in common.</p></div><img className="collage" src={collage} alt="" width={1024} height={1024}/></div>
    <section className="slider-panel" aria-label="Connection preferences"><div className="slider-heading"><strong>What kind of connection?</strong><span className="blend-label">{100 - blend}% work · {blend}% personal</span></div><div className="slider-axis"><span className="axis-label"><BriefcaseBusiness className="size-4"/>Work</span><Slider className="connection-slider" min={0} max={100} step={1} value={[blend]} onValueChange={values => setBlend(values[0] ?? 50)} aria-label="Work to Personal connection"/><span className="axis-label axis-personal">Personal<Smile className="size-4"/></span></div><div className="slider-caption"><span>Study partners. Co-conspirators.</span><span>Same wavelength. Different majors.</span></div></section>
    <div className="results-heading"><strong>{ranked.length} people in your orbit</strong><span>{blend < 50 ? 'A little more work-minded' : blend > 50 ? 'A little more personal' : 'A bit of both'}</span></div>
    <div className="mb-3 text-right"><Link to="/connections" className="inline-flex items-center gap-1 text-xs text-muted-foreground">View connection requests <ArrowRight className="size-3"/></Link></div>
    <p className="preview-note"><ShieldCheck/> These are sample profiles, so their badges are only a preview.</p>
    <div className="match-list">{ranked.map(person => <motion.article layout="position" transition={{ type: 'spring', stiffness: 380, damping: 34 }} key={person.id} className="match-card" tabIndex={0} role="button" aria-label={`View ${person.name}'s profile`} onClick={() => setSelected(person)} onKeyDown={event => { if (event.target !== event.currentTarget) return; if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(person); } }}>
     <div className="card-top"><span className={`avatar ${person.color}`}>{person.name.split(' ').map(part => part[0]).join('')}</span><div className="min-w-0"><h2 className="card-name">{person.name}</h2><div className="card-descriptor">{person.descriptor}</div></div><span className="score">{score(person)}<small>%</small></span></div>
     <TrustBadges/>
     <div className="chip-list card-chips">{profileOf(person).interests.map(item => <span key={item} className="chip-button" data-shared={interests.includes(item)}>{item}</span>)}</div>
     <div className="why-label">{profileOf(person).prompt}</div><p className="why-copy">{profileOf(person).reply}</p><div className="card-bottom"><span className="component-scores">Work {person.work} / Personal {person.personal}</span><Button variant="connect" data-sent={sent.includes(person.id)} aria-pressed={sent.includes(person.id)} aria-label={`${sent.includes(person.id) ? 'Cancel request to' : 'Connect with'} ${person.name}`} onClick={event => { event.stopPropagation(); toggleRequest(person.id); }}>{sent.includes(person.id) ? <Check className="size-3"/> : <Plus className="size-3"/>}{sent.includes(person.id) ? 'Request sent' : 'Connect'}</Button></div>
    </motion.article>)}</div>
   </>}
  </main>
  <footer className="page-footer"><span>Venn · A student connection experiment</span><span className="footer-script">People, not categories.</span></footer>
  <Dialog.Root open={selected !== null} onOpenChange={open => { if (!open) setSelected(null); }}><Dialog.Portal><Dialog.Overlay className="detail-overlay"/><Dialog.Content className="detail-panel"><Dialog.Close asChild><Button variant="ghost" size="icon" className="detail-close" aria-label="Close match details"><X/></Button></Dialog.Close>{selected && <>
   <div className="detail-hero"><span className={`avatar ${selected.color}`}>{selected.name.split(' ').map(part => part[0]).join('')}</span><TrustBadges/></div><Dialog.Title className="detail-title">{selected.name}</Dialog.Title><Dialog.Description className="card-descriptor">{selected.descriptor}</Dialog.Description>
   <div className="detail-scores"><span className="score">{score(selected)}<small>% overlap</small></span><span className="component-scores">Work {selected.work} / Personal {selected.personal}</span></div>
   <section className="detail-answer"><h3 className="detail-question">{profileOf(selected).prompt}</h3><p>{profileOf(selected).reply}</p></section>
   <section className="detail-answer"><h3 className="detail-question">Your vibes, side by side</h3>
    {vibeScales.map(([left, right], index) => { const theirs = profileOf(selected).vibes[index] ?? 50; const yours = vibes[index] ?? 50; return <div className="vibe-row" key={left}><div className="vibe-ends"><span>{left}</span><span>{right}</span></div><div className="vibe-compare" role="img" aria-label={`${left} 0, ${right} 100. You ${yours}, ${selected.name} ${theirs}`}><i style={{ left: `${Math.min(theirs, yours)}%`, width: `${Math.abs(theirs - yours)}%` }}/><b data-you style={{ left: `${yours}%` }}/><b style={{ left: `${theirs}%` }}/></div></div>; })}
    <div className="vibe-key"><span><b data-you/>You</span><span><b/>{selected.name.split(' ')[0]}</span></div>
   </section>
   <section className="detail-answer"><h3 className="detail-question">Into</h3><div className="chip-list">{profileOf(selected).interests.map(item => <span key={item} className="chip-button" data-shared={interests.includes(item)}>{item}</span>)}</div>{sharedInterests(selected, interests).length > 0 && <p>You both picked {sharedInterests(selected, interests).join(', ')}.</p>}</section>
   <details className="detail-answer"><summary>Read more from {selected.name.split(' ')[0]}</summary>{selected.answers.map((answer, index) => <div key={index} className="detail-more"><h3 className="detail-question">{prompts[index]}</h3><p><HighlightedAnswer text={answer} phrase={selected.highlights[index] ?? ''}/></p></div>)}</details>
   <Button className="w-full" variant="venn" aria-pressed={sent.includes(selected.id)} onClick={() => toggleRequest(selected.id)}>{sent.includes(selected.id) ? <><Check/>Request sent</> : <>Connect with {selected.name.split(' ')[0]}<ArrowRight/></>}</Button>
   <Button className="mt-3 w-full" variant="ghost" onClick={() => { setHidden(previous => [...previous, selected.id]); setSelected(null); }}><Flag/>Hide this profile</Button>
  </>}</Dialog.Content></Dialog.Portal></Dialog.Root>
 </div></MotionConfig>;
}
