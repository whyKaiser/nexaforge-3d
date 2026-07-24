const $ = id => document.getElementById(id);
const isEnglish = () => document.documentElement.lang === 'en';
const copy = (ar, en) => isEnglish() ? en : ar;

const PERFORMANCE_KEY = 'nexaforgePerformanceProfile';
const VERSION_KEY = 'nexaforgeAssetVersions';
const validPerformanceProfiles = new Set(['auto', 'full', 'balanced', 'eco']);
let activeVersionUrl = '';
let preparedAsset = null;
let prepareSerial = 0;
let versionsRenderSerial = 0;

function safeJson(key, fallback) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || 'null');
    return parsed ?? fallback;
  } catch (_) {
    return fallback;
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function downloadText(content, filename, type = 'text/plain;charset=utf-8') {
  downloadBlob(new Blob([content], { type }), filename);
}

function currentSource() {
  const viewer = $('viewer');
  return viewer?.src || viewer?.getAttribute('src') || '';
}

function safeAssetName(value) {
  return String(value || 'nexaforge-asset').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-').slice(0, 90) || 'nexaforge-asset';
}

function currentAssetName() {
  return safeAssetName(window.lastConvertBaseName || window.lastAssetMeta?.notes || 'nexaforge-asset');
}

function resolvePerformance(choice) {
  if (choice !== 'auto') return choice;
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const memory = Number(navigator.deviceMemory || 8);
  const cores = Number(navigator.hardwareConcurrency || 8);
  if (connection?.saveData || matchMedia('(prefers-reduced-motion: reduce)').matches || memory <= 2 || cores <= 2) return 'eco';
  if (memory <= 4 || cores <= 4 || innerWidth < 900) return 'balanced';
  return 'full';
}

function tuneModelViewer(viewer, resolved) {
  if (!(viewer instanceof Element) || viewer.tagName.toLowerCase() !== 'model-viewer') return;
  if (resolved === 'eco' && viewer.hasAttribute('auto-rotate')) {
    viewer.dataset.nexaAutoRotate = '1';
    viewer.removeAttribute('auto-rotate');
  } else if (resolved !== 'eco' && viewer.dataset.nexaAutoRotate === '1') {
    viewer.setAttribute('auto-rotate', '');
    delete viewer.dataset.nexaAutoRotate;
  }
}

function tuneAllModelViewers(resolved) {
  document.querySelectorAll('model-viewer').forEach(viewer => tuneModelViewer(viewer, resolved));
}

function applyPerformance(choice, persist = true) {
  const normalized = validPerformanceProfiles.has(choice) ? choice : 'auto';
  const resolved = resolvePerformance(normalized);
  document.documentElement.dataset.performance = resolved;
  document.documentElement.dataset.performanceChoice = normalized;
  if (persist) localStorage.setItem(PERFORMANCE_KEY, normalized);
  const select = $('performanceProfile');
  if (select) select.value = normalized;
  const status = $('performanceStatus');
  if (status) {
    const labels = {
      full: copy('كامل — أعلى حركة وجودة', 'Full — maximum motion and quality'),
      balanced: copy('متوازن — جودة جيدة باستهلاك أقل', 'Balanced — good quality with lower usage'),
      eco: copy('اقتصادي — مؤثرات أقل وأخف على الجهاز', 'Eco — fewer effects and lower device load'),
    };
    status.textContent = `${copy('الوضع الفعلي', 'Active mode')}: ${labels[resolved]}`;
  }
  tuneAllModelViewers(resolved);
  window.dispatchEvent(new CustomEvent('nexaforge:performancechange', { detail: { choice: normalized, resolved } }));
}

function normalizeVersionScore(value) {
  const score = Number(value || 0);
  return Math.max(0, Math.min(100, score <= 6 ? Math.round(score / 6 * 100) : Math.round(score)));
}

function scoreFromMeta(meta = {}) {
  const explicit = meta.ready_gate && typeof meta.ready_gate === 'object' ? Object.values(meta.ready_gate) : [];
  const checks = explicit.length ? explicit : [
    typeof meta.faces === 'number' && meta.faces >= 300 && meta.faces <= 100000,
    typeof meta.height_m === 'number' && meta.height_m >= 0.01 && meta.height_m <= 100,
    !!meta.pivot_corrected,
    !!meta.lod_faces && Object.keys(meta.lod_faces).length > 0,
    !!meta.pbr_generated,
    !!meta.watertight,
  ];
  return checks.length ? Math.round(checks.filter(Boolean).length / checks.length * 100) : 0;
}

function recordVersion(meta, overrides = {}) {
  const stored = safeJson(VERSION_KEY, []);
  const versions = Array.isArray(stored) ? stored : [];
  const record = {
    job_id: overrides.job_id || meta?.job_id || `local-${Date.now()}`,
    name: overrides.name || currentAssetName(),
    created_at: overrides.created_at || meta?.created_at || Date.now() / 1000,
    engine: overrides.engine || $('engineProfile')?.value || 'unity',
    faces: overrides.faces ?? meta?.faces,
    height_m: overrides.height_m ?? meta?.height_m,
    watertight: overrides.watertight ?? !!meta?.watertight,
    score: overrides.score ?? scoreFromMeta(meta),
    kind: overrides.kind || meta?.kind || 'generated',
  };
  const next = [record, ...versions.filter(item => item?.job_id !== record.job_id)].slice(0, 100);
  localStorage.setItem(VERSION_KEY, JSON.stringify(next));
  return record;
}

async function localBackups() {
  if (typeof window.listLocalBackups !== 'function') return [];
  try {
    const items = await window.listLocalBackups();
    return Array.isArray(items) ? items : [];
  } catch (_) {
    return [];
  }
}

function activateBackup(version, backup) {
  const viewer = $('viewer');
  if (!viewer || !(backup?.blob instanceof Blob)) return;
  if (activeVersionUrl) URL.revokeObjectURL(activeVersionUrl);
  activeVersionUrl = URL.createObjectURL(backup.blob);
  const meta = backup.meta || { ...version, job_id: version.job_id, local_only: true };
  if (typeof window.activateAssetContext === 'function') {
    window.activateAssetContext({ source:activeVersionUrl, name:backup.baseName || version.name || version.job_id, meta, jobId:version.job_id, serverBacked:false });
  } else {
    viewer.src = activeVersionUrl;
    viewer.style.display = 'block';
    window.lastConvertBaseName = backup.baseName || version.name || version.job_id;
    window.lastConvertJobId = null;
    window.lastAssetMeta = meta;
    window.dispatchEvent(new CustomEvent('nexaforge:assetready', { detail: { meta, jobId: version.job_id, source: activeVersionUrl } }));
  }
  viewer.scrollIntoView({ behavior: 'smooth' });
}

async function renderVersions() {
  const root = $('assetVersionsList');
  if (!root) return;
  const serial = ++versionsRenderSerial;
  const versions = safeJson(VERSION_KEY, []);
  const backups = await localBackups();
  if (serial !== versionsRenderSerial) return;
  const backupsById = new Map(backups.map(item => [String(item.job_id), item]));
  root.replaceChildren();
  if (!Array.isArray(versions) || !versions.length) {
    const empty = document.createElement('p');
    empty.className = 'free-empty';
    empty.textContent = copy('لا توجد نسخ بعد. أول تحويل ناجح سيظهر هنا.', 'No versions yet. Your first successful conversion will appear here.');
    root.append(empty);
    return;
  }

  versions.slice(0, 12).forEach((version, index) => {
    const item = document.createElement('article');
    item.className = 'version-item';
    const main = document.createElement('div');
    const title = document.createElement('b');
    title.textContent = version.name || version.job_id || `${copy('نسخة', 'Version')} ${index + 1}`;
    const detail = document.createElement('small');
    const timestamp = Number(version.created_at || 0);
    const date = new Date(timestamp < 1e12 ? timestamp * 1000 : timestamp);
    const dateText = Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(isEnglish() ? 'en' : 'ar-SA');
    const faces = Number(version.faces || 0);
    detail.textContent = `${dateText} · ${(version.engine || '—').toUpperCase()} · ${faces ? faces.toLocaleString() : '—'} tris`;
    main.append(title, detail);

    const controls = document.createElement('div');
    controls.className = 'version-controls';
    const backup = backupsById.get(String(version.job_id));
    if (backup?.blob instanceof Blob) {
      const openButton = document.createElement('button');
      openButton.type = 'button';
      openButton.textContent = copy('فتح', 'Open');
      openButton.addEventListener('click', () => activateBackup(version, backup));
      const downloadButton = document.createElement('button');
      downloadButton.type = 'button';
      downloadButton.textContent = copy('تنزيل', 'Download');
      downloadButton.addEventListener('click', () => downloadBlob(backup.blob, `${safeAssetName(backup.baseName || version.name)}.glb`));
      controls.append(openButton, downloadButton);
    }

    const score = document.createElement('span');
    const normalizedScore = normalizeVersionScore(version.score);
    score.className = normalizedScore >= 80 ? 'version-score good' : normalizedScore >= 55 ? 'version-score warn' : 'version-score bad';
    score.textContent = `${normalizedScore}%`;
    controls.append(score);
    item.append(main, controls);
    root.append(item);
  });
}

const ENGINE_GUIDES = Object.freeze({
  unity: {
    label: 'Unity',
    steps: [
      ['انسخ GLB وحزمة الخامات إلى Assets/Game/Models', 'Copy the GLB and texture bundle into Assets/Game/Models'],
      ['تحقق من Scale Factor = 1 ومن اتجاه المحاور', 'Verify Scale Factor = 1 and axis orientation'],
      ['أنشئ LODGroup واربط LOD0/LOD1/LOD2', 'Create an LODGroup and assign LOD0/LOD1/LOD2'],
      ['استخدم Collider مبسطًا واختبره في Play Mode', 'Use a simplified Collider and test it in Play Mode'],
    ],
  },
  unreal: {
    label: 'Unreal Engine',
    steps: [
      ['استورد GLB/FBX بوحدة السنتيمتر', 'Import GLB/FBX using centimeters'],
      ['راجع Material Instances وخرائط Normal/Roughness', 'Review Material Instances and Normal/Roughness maps'],
      ['فعّل Nanite للأصل المناسب أو اربط مستويات LOD', 'Enable Nanite for suitable assets or assign LOD levels'],
      ['أنشئ Simple Collision أو UCX ثم اختبر الفيزياء', 'Create Simple Collision or UCX, then test physics'],
    ],
  },
  godot: {
    label: 'Godot',
    steps: [
      ['ضع GLB داخل res://assets/models', 'Place the GLB under res://assets/models'],
      ['افتح Advanced Import وتحقق من المقياس والخامات', 'Open Advanced Import and verify scale and materials'],
      ['أنشئ MeshInstance3D وCollisionShape3D مناسبًا', 'Create a MeshInstance3D and suitable CollisionShape3D'],
      ['احفظ النتيجة PackedScene واختبرها داخل المستوى', 'Save the result as a PackedScene and test it in-level'],
    ],
  },
});

function selectedEngine() {
  const value = $('engineProfile')?.value || 'unity';
  return ENGINE_GUIDES[value] ? value : 'unity';
}

function renderEngineGuide() {
  const root = $('engineGuideSteps');
  const title = $('engineGuideTitle');
  if (!root) return;
  const guide = ENGINE_GUIDES[selectedEngine()];
  if (title) title.textContent = `${guide.label} · ${copy('خطوات الاستيراد', 'Import checklist')}`;
  root.replaceChildren();
  guide.steps.forEach(([ar, en], index) => {
    const item = document.createElement('li');
    item.textContent = `${String(index + 1).padStart(2, '0')} — ${copy(ar, en)}`;
    root.append(item);
  });
}

function buildGuideMarkdown() {
  const guide = ENGINE_GUIDES[selectedEngine()];
  const meta = window.lastAssetMeta || {};
  const facts = [
    `- Asset: ${currentAssetName()}`,
    `- Engine: ${guide.label}`,
    `- Faces: ${Number(meta.faces || 0).toLocaleString()}`,
    `- Height: ${meta.height_m || 'unknown'} m`,
    `- Watertight: ${meta.watertight ? 'yes' : 'no/unknown'}`,
    `- Generated: ${new Date().toISOString()}`,
  ];
  const steps = guide.steps.map(([, en], index) => `${index + 1}. ${en}`);
  return [`# NexaForge 3D — ${guide.label} Import Guide`, '', ...facts, '', '## Checklist', '', ...steps, '', 'This guide was created locally. Model generation provenance depends on the server you selected.'].join('\n');
}

function directorAdvice(meta = window.lastAssetMeta) {
  if (!meta) return [];
  const advice = [];
  const faces = Number(meta.faces || 0);
  const report = window.lastGltfValidationSource === currentSource() ? window.lastGltfValidationReport : null;
  const validationErrors = Number(report?.issues?.numErrors || 0);
  const validationWarnings = Number(report?.issues?.numWarnings || 0);
  if (validationErrors) advice.push([false, `فحص Khronos وجد ${validationErrors} أخطاء GLB يجب إصلاحها.`, `Khronos validation found ${validationErrors} GLB errors that must be fixed.`]);
  else if (report && validationWarnings) advice.push([false, `فحص Khronos نجح مع ${validationWarnings} تحذيرات تحتاج مراجعة.`, `Khronos validation passed with ${validationWarnings} warnings to review.`]);
  else if (report) advice.push([true, 'فحص Khronos الرسمي ناجح بلا أخطاء.', 'Official Khronos validation passed without errors.']);
  if (!meta.watertight) advice.push([false, 'أغلق الثقوب أو استخدم Collider مبسطًا قبل الفيزياء.', 'Close holes or use a simplified Collider before physics.']);
  const mobile = $('platformProfile')?.value === 'mobile';
  if (mobile && faces > 40000) advice.push([false, 'عدد المضلعات مرتفع للجوال؛ أنشئ LOD أقل من 20K.', 'Polygon count is high for mobile; create an LOD below 20K.']);
  else if (faces > 100000) advice.push([false, 'الأصل يتجاوز ميزانية 100K؛ بسّطه قبل التصدير.', 'The asset exceeds the 100K budget; simplify it before export.']);
  else if (faces > 0) advice.push([true, 'ميزانية الهندسة ضمن الحد العام.', 'Geometry is within the general budget.']);
  if (!meta.pbr_generated) advice.push([false, 'الخامات ناقصة؛ راجع Base Color وNormal وRoughness.', 'Materials are incomplete; review Base Color, Normal and Roughness.']);
  if (!meta.height_m) advice.push([false, 'حدد قياسًا حقيقيًا قبل إدخال الأصل للمحرك.', 'Set a real-world scale before engine import.']);
  if (!meta.pivot_corrected) advice.push([false, 'صحح Pivot إلى قاعدة المجسم.', 'Move the Pivot to the base of the model.']);
  if (!meta.lod_faces || Object.keys(meta.lod_faces).length < 2) advice.push([false, 'أنشئ مستويين LOD على الأقل.', 'Create at least two LOD levels.']);
  if (meta.tone_check?.warning) advice.push([false, String(meta.tone_check.warning), String(meta.tone_check.warning)]);
  return advice.slice(0, 8);
}

function renderDirector(meta = window.lastAssetMeta) {
  const root = $('localDirectorList');
  const score = $('localDirectorScore');
  if (!root || !score) return;
  root.replaceChildren();
  const advice = directorAdvice(meta);
  if (!meta) {
    score.textContent = '—';
    const empty = document.createElement('p');
    empty.className = 'free-empty';
    empty.textContent = copy('يعمل بعد ظهور نتيجة التحويل، بلا API أو اشتراك.', 'Runs after a conversion result appears, with no API or subscription.');
    root.append(empty);
    return;
  }
  const passed = advice.filter(([ok]) => ok).length;
  const result = advice.length ? Math.round((passed + Math.max(0, 6 - advice.length)) / 6 * 100) : 100;
  score.textContent = `${Math.max(0, Math.min(100, result))}%`;
  advice.forEach(([ok, ar, en]) => {
    const item = document.createElement('div');
    item.className = `director-item ${ok ? 'ok' : 'warn'}`;
    item.textContent = `${ok ? '✓' : '!'} ${copy(ar, en)}`;
    root.append(item);
  });
}

function updateShareButton() {
  const button = $('freeShareAssetBtn');
  if (!button) return;
  const source = currentSource();
  const ready = Boolean(source && preparedAsset?.source === source && preparedAsset.blob);
  button.disabled = !source;
  button.textContent = ready ? copy('مشاركة ملف GLB', 'Share GLB file') : copy('تجهيز GLB للمشاركة', 'Prepare GLB for sharing');
}

async function prepareCurrentAsset() {
  const source = currentSource();
  const status = $('freeShareStatus');
  if (!source) {
    if (status) status.textContent = copy('حوّل أو افتح مجسمًا أولًا.', 'Generate or open a model first.');
    return false;
  }
  const serial = ++prepareSerial;
  preparedAsset = null;
  const button = $('freeShareAssetBtn');
  if (button) button.disabled = true;
  if (status) status.textContent = copy('يجهّز الملف محليًا…', 'Preparing the file locally…');
  try {
    const response = await fetch(source);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    if (serial !== prepareSerial || source !== currentSource()) return false;
    preparedAsset = { source, blob };
    if (status) status.textContent = copy('الملف جاهز. اضغط مشاركة مرة ثانية.', 'File ready. Press Share once more.');
    return true;
  } catch (error) {
    if (serial === prepareSerial && status) status.textContent = `${copy('تعذر تجهيز الملف', 'Could not prepare the file')}: ${error?.message || error}`;
    return false;
  } finally {
    if (serial === prepareSerial) updateShareButton();
  }
}

async function shareCurrentAsset() {
  const status = $('freeShareStatus');
  const source = currentSource();
  if (!source) {
    updateShareButton();
    return;
  }
  if (!preparedAsset || preparedAsset.source !== source) {
    await prepareCurrentAsset();
    return;
  }
  const file = new File([preparedAsset.blob], `${currentAssetName()}.glb`, { type: 'model/gltf-binary' });
  try {
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ title: currentAssetName(), text: 'NexaForge 3D review asset', files: [file] });
      if (status) status.textContent = copy('تم فتح مشاركة النظام.', 'System sharing opened.');
    } else {
      downloadBlob(file, file.name);
      if (status) status.textContent = copy('المشاركة غير مدعومة؛ نُزّل الملف بدلًا منها.', 'Sharing is unavailable; the file was downloaded instead.');
    }
  } catch (error) {
    if (error?.name === 'AbortError') {
      if (status) status.textContent = copy('أُلغيت المشاركة. الملف ما زال جاهزًا.', 'Sharing cancelled. The file is still ready.');
    } else {
      downloadBlob(file, file.name);
      if (status) status.textContent = copy('تعذرت مشاركة النظام؛ نُزّل الملف بدلًا منها.', 'System sharing failed; the file was downloaded instead.');
    }
  }
}

function resetSourceState() {
  const source = currentSource();
  if (activeVersionUrl && source !== activeVersionUrl) {
    URL.revokeObjectURL(activeVersionUrl);
    activeVersionUrl = '';
  }
  prepareSerial += 1;
  preparedAsset = null;
  const status = $('freeShareStatus');
  if (status) status.textContent = source
    ? copy('اضغط تجهيز، ثم اضغط مشاركة.', 'Press Prepare, then press Share.')
    : copy('افتح مجسمًا لتفعيل المشاركة المحلية.', 'Open a model to enable local sharing.');
  updateShareButton();
}

async function handleDerivedAsset(event) {
  const detail = event.detail || {};
  if (!detail.bytes || detail.kind !== 'optimized') return;
  const jobId = `optimized-${Date.now()}`;
  const baseName = safeAssetName(String(detail.name || `${currentAssetName()}_optimized.glb`).replace(/\.glb$/i, ''));
  const meta = { ...(detail.meta || window.lastAssetMeta || {}), job_id: jobId, created_at: Date.now() / 1000, kind: 'optimized', derived_from: detail.parentSource || currentSource(), local_only: true };
  const blob = new Blob([detail.bytes], { type: 'model/gltf-binary' });
  if (typeof window.saveToLocalBackup === 'function') await window.saveToLocalBackup(jobId, baseName, blob, meta);
  recordVersion(meta, { job_id: jobId, name: baseName, kind: 'optimized' });
  await renderVersions();
}

function localizeFreeUi() {
  document.querySelectorAll('[data-free-ar][data-free-en]').forEach(element => {
    element.textContent = copy(element.dataset.freeAr, element.dataset.freeEn);
  });
  applyPerformance($('performanceProfile')?.value || 'auto', false);
  renderVersions();
  renderEngineGuide();
  renderDirector();
  updateShareButton();
}

function init() {
  const savedPerformance = localStorage.getItem(PERFORMANCE_KEY) || 'auto';
  applyPerformance(savedPerformance, false);
  $('performanceProfile')?.addEventListener('change', event => applyPerformance(event.target.value));
  $('refreshVersionsBtn')?.addEventListener('click', renderVersions);
  $('exportVersionsBtn')?.addEventListener('click', () => {
    const versions = safeJson(VERSION_KEY, []);
    downloadText(JSON.stringify({ schema: 'nexaforge-versions/1.0', exported_at: new Date().toISOString(), versions }, null, 2), 'nexaforge-asset-versions.json', 'application/json');
  });
  $('downloadEngineGuideBtn')?.addEventListener('click', () => downloadText(buildGuideMarkdown(), `${currentAssetName()}-${selectedEngine()}-import.md`, 'text/markdown;charset=utf-8'));
  $('freeShareAssetBtn')?.addEventListener('click', shareCurrentAsset);
  $('engineProfile')?.addEventListener('change', () => { renderEngineGuide(); renderDirector(); });
  $('platformProfile')?.addEventListener('change', () => renderDirector());

  const viewer = $('viewer');
  if (viewer) new MutationObserver(resetSourceState).observe(viewer, { attributes: true, attributeFilter: ['src'] });
  const modelViewerObserver = new MutationObserver(records => {
    const resolved = document.documentElement.dataset.performance || 'balanced';
    records.forEach(record => record.addedNodes.forEach(node => {
      if (!(node instanceof Element)) return;
      tuneModelViewer(node, resolved);
      node.querySelectorAll?.('model-viewer').forEach(item => tuneModelViewer(item, resolved));
    }));
  });
  modelViewerObserver.observe(document.body, { childList: true, subtree: true });

  window.addEventListener('nexaforge:assetready', event => {
    renderVersions();
    setTimeout(renderVersions, 500);
    renderDirector(event.detail?.meta);
    resetSourceState();
  });
  window.addEventListener('nexaforge:assetderived', event => { handleDerivedAsset(event); });
  window.addEventListener('nexaforge:validationcomplete', event => {
    if (event.detail?.source === currentSource()) renderDirector();
  });
  window.addEventListener('nexaforge:enginechange', () => {
    renderEngineGuide();
    renderDirector();
    if (window.lastAssetMeta) window.renderEngineValidator?.(window.lastAssetMeta);
  });
  window.addEventListener('nexaforge:languagechange', localizeFreeUi);
  window.addEventListener('pagehide', () => {
    modelViewerObserver.disconnect();
    if (activeVersionUrl) URL.revokeObjectURL(activeVersionUrl);
  }, { once: true });

  localizeFreeUi();
  resetSourceState();
  window.nexaFreeTools = { renderVersions, renderDirector, renderEngineGuide, applyPerformance, prepareCurrentAsset };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
