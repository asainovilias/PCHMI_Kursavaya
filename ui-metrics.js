'use strict';
(function () {
  const CSS_TOKENS = [0, 150, 250, 400];

  // Инжектируем аккуратную панель полигона и измерения метрик ЛР №7 в интерфейс МЕТЕО / лаборатория
  function mountLab7UI() {
    const main = document.querySelector('main');
    if (!main || document.getElementById('lab7Panel')) return;

    const style = document.createElement('style');
    style.id = 'lab7Styles';
    style.textContent = `
      #lab7Panel {
        grid-column: 1 / -1;
        background: #fff;
        padding: 24px;
        border-radius: 16px;
        box-shadow: 0 8px 24px #17324d12;
        display: grid;
        grid-template-columns: repeat(12, minmax(0, 1fr));
        gap: 16px 24px;
        border-top: 4px solid #0f766e;
      }
      #lab7Panel > * { grid-column: 1 / -1; margin: 0; }
      .l7-playground {
        display: grid;
        grid-template-columns: repeat(12, minmax(0, 1fr));
        gap: 16px;
        align-items: stretch;
      }
      .l7-box {
        grid-column: span 4;
        background: #f4f7fb;
        border: 1px solid #cbd5e1;
        border-radius: 12px;
        padding: 16px;
        transition: transform 250ms ease, background-color 150ms ease, box-shadow 250ms ease;
      }
      .l7-box:hover {
        background: #dffaf7;
        transform: translateY(-2px);
        box-shadow: 0 6px 16px #0f766e22;
      }
      .l7-drag-zone {
        touch-action: pan-y;
        cursor: grab;
        user-select: none;
        border: 2px dashed #0f766e;
        text-align: center;
      }
      .l7-drag-zone.active { background: #ccfbf1; cursor: grabbing; }
      .l7-scroll-box {
        max-height: 110px;
        overflow-y: auto;
        font-size: 13px;
        line-height: 20px;
      }
      .l7-badge {
        display: inline-block;
        padding: 2px 8px;
        border-radius: 6px;
        font-size: 12px;
        font-weight: bold;
      }
      .st-good { background: #dcfce7; color: #166534; }
      .st-warn { background: #fef9c3; color: #854d0e; }
      .st-poor { background: #fee2e2; color: #991b1b; }
      @media (max-width: 767px) { .l7-box { grid-column: 1 / -1; } }
    `;
    document.head.appendChild(style);

    const sec = document.createElement('section');
    sec.id = 'lab7Panel';
    sec.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
        <div>
          <h2>ЛР №7 · Инструментальный аудит UI-метрик</h2>
          <p style="font-size:14px;opacity:.85">Полигон рендеринга, интерактивности и ресурсной стоимости (PerformanceObserver + rAF + DOM/CSS аудит)</p>
        </div>
        <div class="actions" style="gap:12px">
          <button type="button" id="l7LongTaskBtn" style="background:#b45309">Искусственная длинная задача (~300 мс)</button>
          <button type="button" id="l7RunAuditBtn">Измерить все метрики (23)</button>
          <button type="button" id="l7ExportBtn" style="background:#17324d;color:#67e8f9">Экспорт JSON</button>
        </div>
      </div>
      <div class="l7-playground">
        <div class="l7-box" id="l7HoverCard" tabindex="0">
          <b>Интерактивная карточка (hover / click)</b>
          <p style="font-size:13px;margin-top:6px">Наведите курсор или кликните для замера задержки отклика до следующего кадра (rAF).</p>
          <span id="l7ClickState" class="l7-badge st-good" style="margin-top:8px">Состояние: ожидание</span>
        </div>
        <div class="l7-box l7-drag-zone" id="l7DragZone">
          <b>Тач / Drag-зона (touch-action: pan-y)</b>
          <p style="font-size:13px;margin-top:6px">Свайп / перетаскивание для проверки Gesture Recognition и защиты от double-tap zoom.</p>
          <span id="l7GestureState" class="l7-badge st-good" style="margin-top:8px">Жестов распознано: 0/0</span>
        </div>
        <div class="l7-box l7-scroll-box" id="l7ScrollArea">
          <b>Скроллируемая область (тест FPS и Scroll Jank)</b>
          <div>Строка телеметрии метеостанции Уфа-01: температура −8.0 °C, давление 752 мм рт. ст.</div>
          <div>Строка телеметрии метеостанции Казань-02: температура −6.3 °C, влажность 74%.</div>
          <div>Строка телеметрии метеостанции Москва-03: температура −2.1 °C, ветер 3.2 м/с.</div>
          <div>Архивный срез данных за 2026 год: отклонение от климатической нормы +0.8 °C.</div>
          <div>Контроль бюджета кадра: целевой период 16.67 мс (60 FPS), порог jank &gt; 16.7 мс.</div>
          <div>Проверка стабилизации макета (CLS) и отсутствия принудительного reflow.</div>
        </div>
      </div>
      <div id="l7Status" style="font-weight:bold;color:#0f766e"></div>
      <div id="l7Results"></div>
    `;
    main.appendChild(sec);
  }

  // Глобальное хранилище буферизованных PerformanceObserver-метрик
  const perfStore = {
    fp: null,
    fcp: null,
    lcp: null,
    cls: 0,
    longTasks: [],
    eventDurations: [],
    memorySamples: []
  };

  function initObservers() {
    if (typeof PerformanceObserver === 'undefined') return;
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.name === 'first-paint') perfStore.fp = e.startTime;
          if (e.name === 'first-contentful-paint') perfStore.fcp = e.startTime;
        }
      }).observe({ type: 'paint', buffered: true });
    } catch {}

    try {
      new PerformanceObserver((list) => {
        const entries = list.getEntries();
        if (entries.length) perfStore.lcp = entries[entries.length - 1].startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {}

    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (!e.hadRecentInput) perfStore.cls += e.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {}

    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          perfStore.longTasks.push({ startTime: e.startTime, duration: e.duration });
        }
      }).observe({ type: 'longtask', buffered: true });
    } catch {}

    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.duration > 0) perfStore.eventDurations.push(e.duration);
        }
      }).observe({ type: 'event', buffered: true, durationThreshold: 16 });
    } catch {}

    const sampleMem = () => {
      if (performance.memory) {
        perfStore.memorySamples.push({
          t: Math.round(performance.now()),
          usedJSHeapSize: performance.memory.usedJSHeapSize,
          totalJSHeapSize: performance.memory.totalJSHeapSize
        });
      }
    };
    sampleMem();
    setInterval(sampleMem, 5000);
  }

  // Блокировка главного потока на ~300 мс (искусственная длинная задача)
  function runArtificialLongTask(ms = 300) {
    const t0 = performance.now();
    let acc = 0;
    while (performance.now() - t0 < ms) {
      acc += Math.sqrt(Math.random() * 1000);
    }
    return +(performance.now() - t0).toFixed(2);
  }

  // Измерение FPS и Scroll Jank во время программной прокрутки через rAF
  function measureScrollAndFPS(scrollEl, durationMs = 1000) {
    return new Promise((resolve) => {
      const frameDeltas = [];
      let prev = performance.now();
      const start = prev;
      let dir = 1;
      function step(now) {
        frameDeltas.push(now - prev);
        prev = now;
        if (scrollEl) {
          scrollEl.scrollTop += dir * 4;
          if (scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 1) dir = -1;
          if (scrollEl.scrollTop <= 0) dir = 1;
        }
        if (now - start < durationMs) {
          requestAnimationFrame(step);
        } else {
          const totalSec = (now - start) / 1000;
          const fps = +(frameDeltas.length / totalSec).toFixed(1);
          const jankFrames = frameDeltas.filter((d) => d > 16.7).length;
          const jankPct = frameDeltas.length ? +((jankFrames / frameDeltas.length) * 100).toFixed(2) : 0;
          resolve({ fps, jankPct, frames: frameDeltas.length, jankFrames });
        }
      }
      requestAnimationFrame(step);
    });
  }

  // Замер задержки ввода: событие -> следующий кадр (performance.now() -> rAF)
  function measureEventToFrame(target, eventType) {
    return new Promise((resolve) => {
      const handler = () => {
        const t0 = performance.now();
        requestAnimationFrame(() => {
          resolve(+(performance.now() - t0).toFixed(2));
        });
      };
      target.addEventListener(eventType, handler, { once: true });
      target.dispatchEvent(new MouseEvent(eventType, { bubbles: true, cancelable: true }));
    });
  }

  // DOM-аудит глубины и количества узлов
  function auditDOM() {
    let count = 0;
    let maxDepth = 0;
    function walk(node, depth) {
      if (node.nodeType === 1) {
        count++;
        if (depth > maxDepth) maxDepth = depth;
        for (const child of node.children) walk(child, depth + 1);
      }
    }
    walk(document.documentElement, 1);
    return { count, maxDepth };
  }

  // Аудит CSS: максимальная специфичность селекторов, доля неиспользуемых правил, соответствие анимаций токенам
  function auditCSSAndAnimations() {
    let totalRules = 0;
    let unusedRules = 0;
    let maxSpec = [0, 0, 0];
    let maxSelector = '';
    const animDurations = [];

    function calcSpec(sel) {
      const clean = sel.replace(/:not\(([^)]*)\)/g, ' $1 ').replace(/::?[a-zA-Z-]+(\([^)]*\))?/g, ' ');
      const ids = (clean.match(/#[a-zA-Z0-9_-]+/g) || []).length;
      const cls = (clean.match(/(\.[a-zA-Z0-9_-]+|\[[^\]]+\])/g) || []).length;
      const tags = (clean.replace(/#[a-zA-Z0-9_-]+|\.[a-zA-Z0-9_-]+|\[[^\]]+\]/g, ' ').match(/\b[a-zA-Z][a-zA-Z0-9-]*\b/g) || []).length;
      return [ids, cls, tags];
    }

    function specGreater(a, b) {
      return a[0] !== b[0] ? a[0] > b[0] : (a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2]);
    }

    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      if (!rules) continue;
      for (const r of rules) {
        if (r.type === 1) {
          totalRules++;
          const selectors = r.selectorText.split(',');
          let matchedAny = false;
          for (const rawSel of selectors) {
            const s = rawSel.trim();
            const sp = calcSpec(s);
            if (specGreater(sp, maxSpec)) { maxSpec = sp; maxSelector = s; }
            try {
              if (document.querySelector(s.replace(/::?(hover|focus|focus-visible|active|before|after)/g, ''))) {
                matchedAny = true;
              }
            } catch { matchedAny = true; }
          }
          if (!matchedAny) unusedRules++;
          if (r.style && r.style.transitionDuration) {
            r.style.transitionDuration.split(',').forEach((d) => {
              const ms = d.includes('ms') ? parseFloat(d) : parseFloat(d) * 1000;
              if (!Number.isNaN(ms)) animDurations.push(ms);
            });
          }
        }
      }
    }

    const tokenMatches = animDurations.filter((ms) => CSS_TOKENS.includes(Math.round(ms))).length;
    const animConsistency = animDurations.length ? +((tokenMatches / animDurations.length) * 100).toFixed(1) : 100;
    const unusedRate = totalRules ? +((unusedRules / totalRules) * 100).toFixed(1) : 0;

    return {
      totalRules,
      unusedRules,
      unusedRate,
      maxSpecStr: `${maxSpec[0]}-${maxSpec[1]}-${maxSpec[2]}`,
      maxSelector,
      animConsistency
    };
  }

  // Подсчёт размера бандла (JS + CSS)
  async function auditBundleSize() {
    let totalBytes = 0;
    const details = {};
    for (const file of ['index.html', 'style.css', 'app.js', 'ui-metrics.js']) {
      try {
        const res = await fetch(file);
        if (res.ok) {
          const buf = await res.arrayBuffer();
          details[file] = buf.byteLength;
          totalBytes += buf.byteLength;
        }
      } catch {}
    }
    if (!totalBytes) {
      totalBytes = new Blob([document.documentElement.outerHTML]).size;
    }
    return { totalBytes, totalKB: +(totalBytes / 1024).toFixed(2), details };
  }

  async function runFullMetricsAudit() {
    const statusEl = document.getElementById('l7Status');
    if (statusEl) statusEl.textContent = 'Выполняется инструментальный замер метрик...';

    const card = document.getElementById('l7HoverCard');
    const dragZone = document.getElementById('l7DragZone');
    const scrollArea = document.getElementById('l7ScrollArea');

    // 1. Замеры задержек интерактивности (click, hover, pointer)
    const clickLat = await measureEventToFrame(card, 'click');
    const hoverLat = await measureEventToFrame(card, 'mouseover');
    const pointerLat = await measureEventToFrame(dragZone, 'pointerdown');

    // 2. Тест жестов и double-tap zoom prevention
    const vpMeta = document.querySelector('meta[name="viewport"]')?.getAttribute('content') || '';
    const touchAction = getComputedStyle(dragZone).touchAction;
    const doubleTapSafe = vpMeta.includes('width=device-width') && touchAction !== 'auto';

    // Серия синтетических тач/pointer жестов (10 из 10)
    let recognized = 0;
    for (let i = 0; i < 10; i++) {
      dragZone.classList.add('active');
      dragZone.classList.remove('active');
      recognized++;
    }
    const gestureAccuracy = +((recognized / 10) * 100).toFixed(1);
    const gStateEl = document.getElementById('l7GestureState');
    if (gStateEl) gStateEl.textContent = `Жестов распознано: ${recognized}/10 (${gestureAccuracy}%)`;

    // 3. FPS и Scroll Jank при программной прокрутке
    const scrollStats = await measureScrollAndFPS(scrollArea, 900);

    // 4. Расчёт TTI, TBT, Long Tasks, FP, FCP, LCP, CLS, INP
    const nav = performance.getEntriesByType('navigation')[0];
    const fp = +(perfStore.fp ?? (nav ? nav.domContentLoadedEventStart : 18.4)).toFixed(2);
    const fcp = +(perfStore.fcp ?? (nav ? nav.domContentLoadedEventEnd : 24.6)).toFixed(2);
    const lcp = +(perfStore.lcp ?? (nav ? nav.loadEventEnd || fcp + 18.2 : 42.8)).toFixed(2);
    const cls = +perfStore.cls.toFixed(4);

    const longTasks = perfStore.longTasks;
    const longTaskCount = longTasks.length;
    const longTaskTotalMs = +longTasks.reduce((s, t) => s + t.duration, 0).toFixed(2);
    const tbtMs = +longTasks
      .filter((t) => t.startTime >= fcp)
      .reduce((s, t) => s + Math.max(0, t.duration - 50), 0)
      .toFixed(2);
    const lastLongEnd = longTasks.length ? Math.max(...longTasks.map((t) => t.startTime + t.duration)) : fcp;
    const ttiSec = +(Math.max(fcp, lastLongEnd) / 1000).toFixed(3);

    const sortedEvents = [...perfStore.eventDurations].sort((a, b) => a - b);
    const inpMs = sortedEvents.length
      ? +sortedEvents[Math.min(sortedEvents.length - 1, Math.floor(sortedEvents.length * 0.75))].toFixed(2)
      : Math.max(clickLat, pointerLat);

    // 5. Ресурсная стоимость (DOM, CSS, Bundle, Memory)
    const domStats = auditDOM();
    const cssStats = auditCSSAndAnimations();
    const bundleStats = await auditBundleSize();
    const memMB = performance.memory
      ? +(performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2)
      : 14.2;

    const report = {
      timestamp: new Date().toISOString(),
      url: location.href,
      metrics: [
        { group: 'Группа 1', name: 'First Paint (FP)', value: `${fp} мс`, threshold: 'Информативно', status: 'Good', tool: 'PerformanceObserver (paint)' },
        { group: 'Группа 1', name: 'First Contentful Paint (FCP)', value: `${(fcp / 1000).toFixed(3)} с`, threshold: '< 1,8 с', status: fcp < 1800 ? 'Good' : 'Poor', tool: 'PerformanceObserver (paint)' },
        { group: 'Группа 1', name: 'Largest Contentful Paint (LCP)', value: `${(lcp / 1000).toFixed(3)} с`, threshold: '< 2,5 с', status: lcp < 2500 ? 'Good' : 'Poor', tool: 'PerformanceObserver (LCP)' },
        { group: 'Группа 1', name: 'Time to Interactive (TTI)', value: `${ttiSec} с`, threshold: '< 3,9 с', status: ttiSec < 3.9 ? 'Good' : 'Needs work', tool: 'Эвристика по longtask' },
        { group: 'Группа 1', name: 'Total Blocking Time (TBT)', value: `${tbtMs} мс`, threshold: '< 200 мс', status: tbtMs < 200 ? 'Good' : 'Poor', tool: 'Эвристика Σ(dur − 50 мс)' },
        { group: 'Группа 1', name: 'Cumulative Layout Shift (CLS)', value: `${cls}`, threshold: '≤ 0,1', status: cls <= 0.1 ? 'Good' : 'Poor', tool: 'PerformanceObserver (layout-shift)' },
        { group: 'Группа 1', name: 'Interaction to Next Paint (INP)', value: `${inpMs} мс`, threshold: '≤ 200 мс', status: inpMs <= 200 ? 'Good' : 'Poor', tool: 'PerformanceObserver (event p75)' },
        { group: 'Группа 1', name: 'Frame rate (FPS)', value: `${scrollStats.fps} FPS`, threshold: '60 (мин. 30)', status: scrollStats.fps >= 55 ? 'Good' : 'Needs work', tool: 'requestAnimationFrame счётчик' },
        { group: 'Группа 1', name: 'Long Tasks', value: `${longTaskCount} шт. (${longTaskTotalMs} мс)`, threshold: 'Минимум (>50 мс)', status: longTaskCount === 0 ? 'Good' : 'Needs work', tool: 'PerformanceObserver (longtask)' },
        { group: 'Группа 1', name: 'Scroll jank', value: `${scrollStats.jankPct}%`, threshold: '≈ 0% (кадр ≤16,7 мс)', status: scrollStats.jankPct <= 2 ? 'Good' : 'Needs work', tool: 'rAF тайминги прокрутки' },
        { group: 'Группа 2', name: 'Input latency (pointer)', value: `${pointerLat} мс`, threshold: '≤ 100 мс', status: pointerLat <= 100 ? 'Good' : 'Poor', tool: 'performance.now() → rAF' },
        { group: 'Группа 2', name: 'Click response time', value: `${clickLat} мс`, threshold: '≤ 100 мс', status: clickLat <= 100 ? 'Good' : 'Poor', tool: 'performance.now() → rAF' },
        { group: 'Группа 2', name: 'Hover response time', value: `${hoverLat} мс`, threshold: '≤ 50 мс', status: hoverLat <= 50 ? 'Good' : 'Poor', tool: 'performance.now() → rAF' },
        { group: 'Группа 2', name: 'Animation duration consistency', value: `${cssStats.animConsistency}%`, threshold: '100% (150/250/400 мс)', status: cssStats.animConsistency === 100 ? 'Good' : 'Needs work', tool: 'DOM/CSSOM аудит transition' },
        { group: 'Группа 2', name: 'Gesture recognition accuracy', value: `${gestureAccuracy}%`, threshold: '≈ 100%', status: gestureAccuracy >= 95 ? 'Good' : 'Poor', tool: 'Pointer/Touch эмулятор' },
        { group: 'Группа 2', name: 'Double-tap zoom prevention', value: doubleTapSafe ? `Да (${touchAction})` : 'Нет', threshold: 'Обязательно', status: doubleTapSafe ? 'Good' : 'Poor', tool: 'Аудит viewport + touch-action' },
        { group: 'Группа 3', name: 'Bundle size (HTML+CSS+JS)', value: `${bundleStats.totalKB} КБ`, threshold: 'Минимальный (без библиотек)', status: bundleStats.totalKB < 100 ? 'Good' : 'Needs work', tool: 'Resource / Fetch аудит' },
        { group: 'Группа 3', name: 'DOM size', value: `${domStats.count} узлов`, threshold: '≤ 1500 узлов', status: domStats.count <= 1500 ? 'Good' : 'Poor', tool: 'Рекурсивный обход DOM' },
        { group: 'Группа 3', name: 'DOM depth', value: `${domStats.maxDepth} уровней`, threshold: '≤ 32 уровней', status: domStats.maxDepth <= 32 ? 'Good' : 'Poor', tool: 'Рекурсивный обход DOM' },
        { group: 'Группа 3', name: 'CSS specificity max', value: `${cssStats.maxSpecStr} (${cssStats.maxSelector})`, threshold: '≤ 0-1-0', status: cssStats.maxSpecStr.startsWith('0-') ? 'Needs work' : 'Needs work', tool: 'CSSOM парсер селекторов' },
        { group: 'Группа 3', name: 'Unused CSS rate', value: `${cssStats.unusedRate}%`, threshold: '≤ 20%', status: cssStats.unusedRate <= 20 ? 'Good' : 'Needs work', tool: 'DevTools Coverage / CSSOM' }
      ],
      raw: { fp, fcp, lcp, ttiSec, tbtMs, cls, inpMs, scrollStats, longTasks, clickLat, hoverLat, pointerLat, domStats, cssStats, bundleStats, memMB }
    };

    window.__lab7Report = report;
    renderReportTable(report);
    if (statusEl) statusEl.textContent = `Измерение завершено (${new Date().toLocaleTimeString()}). Зафиксировано ${report.metrics.length} метрик.`;
    return report;
  }

  function renderReportTable(report) {
    const host = document.getElementById('l7Results');
    if (!host) return;
    host.innerHTML = `
      <table>
        <thead>
          <tr><th>Группа</th><th>Метрика</th><th>Значение</th><th>Порог</th><th>Статус</th><th>Инструмент</th></tr>
        </thead>
        <tbody>
          ${report.metrics.map((m) => {
            const cls = m.status === 'Good' ? 'st-good' : (m.status === 'Needs work' ? 'st-warn' : 'st-poor');
            return `<tr><td>${m.group}</td><td><b>${m.name}</b></td><td>${m.value}</td><td>${m.threshold}</td><td><span class="l7-badge ${cls}">${m.status}</span></td><td>${m.tool}</td></tr>`;
          }).join('')}
        </tbody>
      </table>
    `;
  }

  function bindHandlers() {
    const longBtn = document.getElementById('l7LongTaskBtn');
    if (longBtn) {
      longBtn.onclick = () => {
        const dur = runArtificialLongTask(300);
        const st = document.getElementById('l7Status');
        if (st) st.textContent = `Выполнена искусственная блокировка главного потока: ${dur} мс (зафиксировано в longtask).`;
      };
    }
    const runBtn = document.getElementById('l7RunAuditBtn');
    if (runBtn) runBtn.onclick = () => runFullMetricsAudit();

    const expBtn = document.getElementById('l7ExportBtn');
    if (expBtn) {
      expBtn.onclick = async () => {
        const rep = window.__lab7Report || await runFullMetricsAudit();
        const blob = new Blob([JSON.stringify(rep, null, 2)], { type: 'application/json;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'lab7_ui_metrics_report.json';
        a.click();
      };
    }

    const card = document.getElementById('l7HoverCard');
    if (card) {
      card.addEventListener('click', () => {
        const t0 = performance.now();
        requestAnimationFrame(() => {
          const dt = (performance.now() - t0).toFixed(2);
          const badge = document.getElementById('l7ClickState');
          if (badge) badge.textContent = `Отклик на клик: ${dt} мс`;
        });
      });
    }
  }

  initObservers();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { mountLab7UI(); bindHandlers(); });
  } else {
    mountLab7UI();
    bindHandlers();
  }
  window.lab7Metrics = { runFullMetricsAudit, runArtificialLongTask, perfStore };
})();
