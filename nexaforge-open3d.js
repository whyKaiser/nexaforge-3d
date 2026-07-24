const MODULES = Object.freeze({
  threepipe: 'https://cdn.jsdelivr.net/npm/threepipe@0.5.1/+esm',
  validator: 'https://cdn.jsdelivr.net/npm/gltf-validator@2.0.0-dev.3.10/+esm',
  core: 'https://cdn.jsdelivr.net/npm/@gltf-transform/core@4.4.1/+esm',
  extensions: 'https://cdn.jsdelivr.net/npm/@gltf-transform/extensions@4.4.1/+esm',
  functions: 'https://cdn.jsdelivr.net/npm/@gltf-transform/functions@4.4.1/+esm'
});

const $ = (id) => document.getElementById(id);
const isEnglish = () => document.documentElement.lang === 'en';
const copy = (ar, en) => isEnglish() ? en : ar;
const status = (message) => { const el = $('open3dStatus'); if (el) el.textContent = message; };

let proViewer = null;
let lastSource = '';
let observedSource = '';
let validationRun = 0;
let optimizationRun = 0;
let proViewerRun = 0;

function activeSource() {
  const viewer = $('viewer');
  return viewer?.src || viewer?.getAttribute('src') || '';
}

async function currentBytes() {
  const source = activeSource();
  if (!source) throw new Error(copy('افتح أو حوّل مجسم GLB أولًا.', 'Open or generate a GLB model first.'));
  const response = await fetch(source);
  if (!response.ok) throw new Error(`${copy('تعذر تنزيل المجسم للفحص', 'Could not fetch the model for inspection')} (${response.status})`);
  return { source, bytes: new Uint8Array(await response.arrayBuffer()) };
}

function setToolsEnabled(enabled) {
  for (const id of ['openProViewerBtn', 'validateGlbBtn', 'optimizeGlbBtn']) {
    const button = $(id);
    if (button) button.disabled = !enabled;
  }
  if (enabled) status(copy('الأصل جاهز للفحص والتحسين.', 'The asset is ready for inspection and optimization.'));
}

function renderReport(items) {
  const root = $('open3dReport');
  if (!root) return;
  root.innerHTML = items.map(([label, value]) => `<span>${label}<b>${value}</b></span>`).join('');
  root.style.display = 'grid';
}

function clearReport() {
  const root = $('open3dReport');
  if (root) {
    root.replaceChildren();
    root.style.display = 'none';
  }
  window.lastGltfValidationReport = null;
  window.lastGltfValidationSource = '';
}

async function openProViewer() {
  const button = $('openProViewerBtn');
  const canvas = $('threepipeCanvas');
  if (!button || !canvas) return;
  const run = ++proViewerRun;
  let runViewer = null;
  button.disabled = true;
  status(copy('يحمّل عارض Threepipe الاحترافي عند الطلب…', 'Loading the Threepipe professional viewer on demand…'));
  try {
    const source = activeSource();
    if (!source) throw new Error(copy('لا يوجد مجسم مفتوح.', 'No model is open.'));
    const { ThreeViewer } = await import(MODULES.threepipe);
    if (run !== proViewerRun || source !== activeSource()) return;
    if (proViewer) {
      try { proViewer.dispose(); } catch (_) {}
      proViewer = null;
    }
    canvas.style.display = 'block';
    const performanceProfile = document.documentElement.dataset.performance || 'balanced';
    runViewer = new ThreeViewer({ canvas, msaa: performanceProfile === 'full', renderScale: 'auto', rgbm: performanceProfile !== 'eco' });
    proViewer = runViewer;
    await runViewer.load(source, { autoCenter: true, autoScale: true });
    if (run !== proViewerRun || source !== activeSource()) {
      try { runViewer.dispose(); } catch (_) {}
      if (proViewer === runViewer) proViewer = null;
      if (!proViewer) canvas.style.display = 'none';
      return;
    }
    lastSource = source;
    status(copy('تم فتح المعاينة الاحترافية. استخدم السحب للدوران والعجلة للتقريب.', 'Professional preview ready. Drag to orbit and scroll to zoom.'));
  } catch (error) {
    if (run !== proViewerRun) {
      try { runViewer?.dispose?.(); } catch (_) {}
      if (proViewer === runViewer) proViewer = null;
      return;
    }
    canvas.style.display = 'none';
    status(copy('تعذر تشغيل Threepipe؛ بقيت معاينة AR الأساسية متاحة. ', 'Threepipe could not start; the standard AR preview remains available. ') + (error?.message || error));
  } finally {
    if (run === proViewerRun) button.disabled = !activeSource();
  }
}

async function validateGlb() {
  const button = $('validateGlbBtn');
  if (!button) return;
  const run = ++validationRun;
  button.disabled = true;
  status(copy('يفحص GLB حسب مواصفة Khronos glTF 2.0…', 'Validating against the Khronos glTF 2.0 specification…'));
  try {
    const [{ source, bytes }, validator] = await Promise.all([currentBytes(), import(MODULES.validator)]);
    const report = await validator.validateBytes(bytes, { maxIssues: 100, ignoredIssues: [] });
    if (run !== validationRun || source !== activeSource()) return;
    const issues = report.issues || {};
    const info = report.info || {};
    renderReport([
      [copy('أخطاء', 'Errors'), issues.numErrors ?? 0],
      [copy('تحذيرات', 'Warnings'), issues.numWarnings ?? 0],
      [copy('المثلثات', 'Triangles'), Number(info.totalTriangleCount || 0).toLocaleString()],
      [copy('الخامات', 'Materials'), info.totalMaterialCount ?? 0]
    ]);
    const clean = (issues.numErrors || 0) === 0;
    status(clean
      ? copy('نجح الفحص الرسمي: لا توجد أخطاء تمنع استخدام GLB.', 'Official validation passed: no blocking GLB errors.')
      : copy(`وجد الفاحص ${issues.numErrors} خطأ. نزّل تقرير الأصل وراجع الملف قبل المحرك.`, `Validator found ${issues.numErrors} errors. Review the asset before engine import.`));
    window.lastGltfValidationReport = report;
    window.lastGltfValidationSource = source;
    window.dispatchEvent(new CustomEvent('nexaforge:validationcomplete', { detail: { source, report } }));
  } catch (error) {
    if (run !== validationRun) return;
    status(copy('تعذر إكمال الفحص الرسمي: ', 'Official validation could not complete: ') + (error?.message || error));
  } finally {
    if (run === validationRun) button.disabled = !activeSource();
  }
}

function saveBytes(bytes, name) {
  const blob = new Blob([bytes], { type: 'model/gltf-binary' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

async function optimizeGlb() {
  const button = $('optimizeGlbBtn');
  if (!button) return;
  const run = ++optimizationRun;
  const assetName = window.lastConvertBaseName || 'asset';
  let metaSnapshot = null;
  try { metaSnapshot = window.lastAssetMeta ? JSON.parse(JSON.stringify(window.lastAssetMeta)) : null; } catch (_) { metaSnapshot = window.lastAssetMeta ? { ...window.lastAssetMeta } : null; }
  button.disabled = true;
  status(copy('ينظف البيانات المكررة وغير المستخدمة داخل المتصفح…', 'Removing duplicate and unused data in the browser…'));
  try {
    const [{ source, bytes }, core, extensions, functions] = await Promise.all([
      currentBytes(), import(MODULES.core), import(MODULES.extensions), import(MODULES.functions)
    ]);
    const io = new core.WebIO().registerExtensions(extensions.ALL_EXTENSIONS);
    const document3d = await io.readBinary(bytes);
    await document3d.transform(
      functions.dedup(),
      functions.prune(),
      functions.weld({ tolerance: 0.0001 }),
      functions.resample()
    );
    const optimized = await io.writeBinary(document3d);
    if (run !== optimizationRun || source !== activeSource()) return;
    const before = bytes.byteLength;
    const after = optimized.byteLength;
    const saved = before ? Math.max(0, Math.round((1 - after / before) * 100)) : 0;
    saveBytes(optimized, `${assetName}_optimized.glb`);
    renderReport([
      [copy('قبل', 'Before'), `${(before / 1048576).toFixed(2)} MB`],
      [copy('بعد', 'After'), `${(after / 1048576).toFixed(2)} MB`],
      [copy('التوفير', 'Saved'), `${saved}%`],
      [copy('المعالجة', 'Pipeline'), 'DEDUP + PRUNE + WELD']
    ]);
    status(copy('تم تحسين GLB وتنزيل نسخة جديدة دون تعديل الأصل.', 'Optimized GLB downloaded. The original remains unchanged.'));
    window.dispatchEvent(new CustomEvent('nexaforge:assetderived', { detail: { kind: 'optimized', bytes: optimized, name: `${assetName}_optimized.glb`, parentSource: source, meta: metaSnapshot } }));
  } catch (error) {
    if (run !== optimizationRun) return;
    status(copy('تعذر تحسين هذا الملف في المتصفح: ', 'This file could not be optimized in the browser: ') + (error?.message || error));
  } finally {
    if (run === optimizationRun) button.disabled = !activeSource();
  }
}

function init() {
  $('openProViewerBtn')?.addEventListener('click', openProViewer);
  $('validateGlbBtn')?.addEventListener('click', validateGlb);
  $('optimizeGlbBtn')?.addEventListener('click', optimizeGlb);
  const viewer = $('viewer');
  if (!viewer) return;
  const refresh = () => {
    const source = activeSource();
    if (source !== observedSource) {
      observedSource = source;
      validationRun += 1;
      optimizationRun += 1;
      proViewerRun += 1;
      clearReport();
      try { proViewer?.dispose?.(); } catch (_) {}
      proViewer = null;
      $('threepipeCanvas').style.display = 'none';
      lastSource = '';
    }
    setToolsEnabled(Boolean(source));
  };
  new MutationObserver(refresh).observe(viewer, { attributes: true, attributeFilter: ['src'] });
  window.addEventListener('nexaforge:performancechange', event => {
    if (event.detail?.resolved !== 'eco' || !proViewer) return;
    try { proViewer.dispose(); } catch (_) {}
    proViewer = null;
    $('threepipeCanvas').style.display = 'none';
    status(copy('أُغلقت المعاينة الاحترافية في وضع الأداء الاقتصادي.', 'Professional preview closed in Eco mode.'));
  });
  refresh();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
