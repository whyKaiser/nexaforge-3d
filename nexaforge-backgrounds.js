const root = document.documentElement;
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const compactViewportQuery = window.matchMedia('(max-width: 900px), (pointer: coarse)');
const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
const saveData = Boolean(connection?.saveData);

let performanceProfile = root.dataset.performance || 'balanced';
let storyVisible = false;
let pipelineVisible = false;
let storyHydrated = false;
let pipelineHydrated = false;

const videoAllowed = () => (
  !reducedMotionQuery.matches &&
  !compactViewportQuery.matches &&
  !saveData &&
  performanceProfile !== 'eco' &&
  !document.hidden
);

function createVideo({ src, poster, className, stage }) {
  const video = document.createElement('video');
  video.className = className;
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'none';
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('aria-hidden', 'true');
  video.tabIndex = -1;
  video.dataset.src = src;
  if (poster) video.poster = poster;
  if (stage !== undefined) video.dataset.nfxStage = String(stage);
  return video;
}

function hydrateVideo(video) {
  if (!video || video.src || !video.dataset.src) return;
  video.src = video.dataset.src;
  video.load();
}

function pauseVideo(video) {
  if (!video) return;
  video.pause();
}

function playVideo(video) {
  if (!videoAllowed() || !video) return;
  hydrateVideo(video);
  const attempt = video.play();
  if (attempt?.catch) attempt.catch(() => {});
}

const storySticky = document.getElementById('storySticky');
const storySection = document.getElementById('showreel');
let storyMedia = null;
let storyVideos = [];

if (storySticky && storySection) {
  storyMedia = document.createElement('div');
  storyMedia.className = 'nfx-story-media';
  storyMedia.setAttribute('aria-hidden', 'true');

  const storySources = [
    ['assets/cinematic/nexaforge-bg-threshold.mp4', 'assets/cinematic/nexaforge-bg-threshold.jpg'],
    ['assets/cinematic/nexaforge-bg-topology.mp4', 'assets/cinematic/nexaforge-bg-topology.jpg'],
    ['assets/cinematic/nexaforge-bg-refine.mp4', 'assets/cinematic/nexaforge-bg-refine.jpg']
  ];

  storyVideos = storySources.map(([src, poster], stage) => {
    const video = createVideo({ src, poster, className: 'nfx-story-video', stage });
    storyMedia.append(video);
    return video;
  });

  const finalStill = document.createElement('div');
  finalStill.className = 'nfx-story-still';
  finalStill.dataset.nfxStage = '3';
  storyMedia.append(finalStill);
  storySticky.prepend(storyMedia);
}

function syncStoryMedia() {
  if (!storyMedia || !storySticky) return;
  const stage = Math.max(0, Math.min(3, Number(storySticky.dataset.stage) || 0));
  storyMedia.querySelectorAll('[data-nfx-stage]').forEach(layer => {
    const active = Number(layer.dataset.nfxStage) === stage;
    layer.classList.toggle('is-active', active);
    if (layer instanceof HTMLVideoElement) {
      if (active && storyVisible && videoAllowed()) playVideo(layer);
      else pauseVideo(layer);
    }
  });
}

const storyStageObserver = storySticky ? new MutationObserver(syncStoryMedia) : null;
storyStageObserver?.observe(storySticky, { attributes: true, attributeFilter: ['data-stage'] });

const storyVisibilityObserver = storySection ? new IntersectionObserver(entries => {
  const entry = entries[0];
  storyVisible = Boolean(entry?.isIntersecting);
  if (storyVisible && videoAllowed() && !storyHydrated) {
    storyHydrated = true;
    storyVideos.forEach(hydrateVideo);
  }
  syncStoryMedia();
}, { threshold: .01 }) : null;
storyVisibilityObserver?.observe(storySection);

const pipelineBackground = document.querySelector('.pipeline-shot-bg');
const pipelineShot = document.querySelector('.pipeline-shot');
let pipelineVideo = null;

if (pipelineBackground && pipelineShot) {
  pipelineVideo = createVideo({
    src: 'assets/cinematic/nexaforge-bg-refine.mp4',
    poster: 'assets/cinematic/nexaforge-bg-refine.jpg',
    className: 'nfx-pipeline-video'
  });
  pipelineBackground.append(pipelineVideo);
}

function syncPipelineMedia() {
  const active = pipelineVisible && videoAllowed();
  pipelineVideo?.classList.toggle('is-active', active);
  if (active) playVideo(pipelineVideo);
  else pauseVideo(pipelineVideo);
}

const pipelineVisibilityObserver = pipelineShot ? new IntersectionObserver(entries => {
  pipelineVisible = Boolean(entries[0]?.isIntersecting);
  if (pipelineVisible && videoAllowed() && !pipelineHydrated) {
    pipelineHydrated = true;
    hydrateVideo(pipelineVideo);
  }
  syncPipelineMedia();
}, { threshold: .08 }) : null;
pipelineVisibilityObserver?.observe(pipelineShot);

const backdropTargets = [
  ['#capabilities', 'threshold'],
  ['#howItWorks', 'topology'],
  ['#useCases', 'sculpture'],
  ['#studio', 'world']
];

backdropTargets.forEach(([selector, scene]) => {
  const section = document.querySelector(selector);
  if (!section || section.querySelector(':scope > .nfx-section-backdrop')) return;
  section.classList.add('nfx-has-backdrop');
  const backdrop = document.createElement('div');
  backdrop.className = 'nfx-section-backdrop';
  backdrop.dataset.nfxBackdrop = scene;
  backdrop.setAttribute('aria-hidden', 'true');
  section.prepend(backdrop);
});

const assetShots = Array.from(document.querySelectorAll('.asset-shot'));
const assetObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => entry.target.classList.toggle('is-in-view', entry.isIntersecting));
}, { threshold: .18 });
assetShots.forEach(shot => assetObserver.observe(shot));

function appendVisualCredit() {
  const footerBottom = document.querySelector('.footer-bottom');
  if (!footerBottom || footerBottom.querySelector('.nfx-visual-credit')) return;

  const credit = document.createElement('small');
  credit.className = 'nfx-visual-credit';
  credit.append(document.createTextNode('Cinematic backgrounds: '));

  const pixabay = document.createElement('a');
  pixabay.href = 'https://pixabay.com/videos/architecture-minimalism-concrete-327458/';
  pixabay.target = '_blank';
  pixabay.rel = 'noopener noreferrer';
  pixabay.textContent = 'Solarselle77 / Pixabay';
  credit.append(pixabay, document.createTextNode(' · '));

  const mixkit = document.createElement('a');
  mixkit.href = 'https://mixkit.co/free-stock-video/complex-industrial-construction-made-with-metal-beams-40723/';
  mixkit.target = '_blank';
  mixkit.rel = 'noopener noreferrer';
  mixkit.textContent = 'Edgar Fernandez / Mixkit';
  credit.append(mixkit);
  footerBottom.append(credit);
}

appendVisualCredit();
root.classList.add('nfx-backgrounds-ready');
syncStoryMedia();
syncPipelineMedia();

window.addEventListener('nexaforge:performancechange', event => {
  performanceProfile = event.detail?.resolved || root.dataset.performance || 'balanced';
  if (performanceProfile === 'eco') {
    storyVideos.forEach(pauseVideo);
    pauseVideo(pipelineVideo);
  }
  syncStoryMedia();
  syncPipelineMedia();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    storyVideos.forEach(pauseVideo);
    pauseVideo(pipelineVideo);
  } else {
    syncStoryMedia();
    syncPipelineMedia();
  }
});

reducedMotionQuery.addEventListener?.('change', () => {
  syncStoryMedia();
  syncPipelineMedia();
});

compactViewportQuery.addEventListener?.('change', () => {
  syncStoryMedia();
  syncPipelineMedia();
});

window.addEventListener('pagehide', () => {
  storyStageObserver?.disconnect();
  storyVisibilityObserver?.disconnect();
  pipelineVisibilityObserver?.disconnect();
  assetObserver.disconnect();
  storyVideos.forEach(pauseVideo);
  pauseVideo(pipelineVideo);
}, { once: true });
