'use strict';
/**
 * Автономный модуль измерения количественных UX-метрик (Лабораторная работа №8)
 * Подключение: добавить <script src="ux-metrics.js"></script> после app.js в index.html
 * Собирает: TSR, Time on Task (медиана), Completion rate, Learnability, Abandonment,
 * Error-free, Error rate, Errors per task, Misclick rate, Backtracking, Assistance,
 * SEQ (1-7), SUS (10 вопросов), UMUX-LITE (2 вопроса), NPS, CSAT, CES, Likert.
 */
(function () {
  const STORAGE_KEY = 'meteo_ux_metrics_v8';
  const SUS_QUESTIONS = [
    '1. Я бы хотел(а) использовать эту систему регулярно.',
    '2. Система показалась мне неоправданно сложной.',
    '3. Система показалась мне простой в использовании.',
    '4. Мне потребовалась бы помощь специалиста для работы с системой.',
    '5. Различные функции системы хорошо интегрированы между собой.',
    '6. В системе слишком много несогласованности.',
    '7. Большинство людей очень быстро освоят эту систему.',
    '8. Система показалась мне громоздкой в использовании.',
    '9. Я чувствовал(а) себя уверенно при работе с системой.',
    '10. Мне пришлось многому научиться, прежде чем начать работу.'
  ];

  function loadStore() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || { sessions: [], clicks: 0, misclicks: 0, backtracks: 0 };
    } catch {
      return { sessions: [], clicks: 0, misclicks: 0, backtracks: 0 };
    }
  }

  const uxStore = loadStore();
  let lastPage = 'F1';
  let currentAssistance = false;
  let currentMisclicks = 0;
  let currentClicks = 0;
  let currentBacktracks = 0;
  let currentSeq = {};

  function saveStore() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(uxStore)); } catch {}
  }

  function median(arr) {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function calcSUS(answers) {
    if (!answers || answers.length !== 10) return null;
    const sum = answers.reduce((acc, val, idx) => acc + (idx % 2 === 0 ? val - 1 : 5 - val), 0);
    return +(sum * 2.5).toFixed(1);
  }

  function calcUmuxLite(q1, q2) {
    // 7-балльная шкала -> ((q1 + q2 - 2) * 100) / 12
    return +(((q1 + q2 - 2) * 100) / 12).toFixed(1);
  }

  // Трекинг кликов, ложных кликов и возвратов на странице
  document.addEventListener('click', (e) => {
    const meteo = window.meteo;
    if (!meteo || !meteo.state || !meteo.state.run) return;
    if (e.target.closest('#uxPanel')) return;
    currentClicks++;
    const btn = e.target.closest('button, a, input, select');
    if (!btn) {
      currentMisclicks++;
      return;
    }
    if (btn.id === 'printReport' || btn.id === 'mapButton') {
      const sc = meteo.state.run;
      const expected = sc.steps[meteo.state.step]?.action;
      if ((btn.id === 'printReport' && expected !== 'print_report') ||
          (btn.id === 'mapButton' && expected !== 'show_map')) {
        currentMisclicks++;
      }
    }
    if (btn.dataset && btn.dataset.page) {
      const targetPage = btn.dataset.page;
      if (targetPage === lastPage || targetPage === 'tests') currentBacktracks++;
      lastPage = targetPage;
    }
  }, true);

  function mountUXPanel() {
    const main = document.querySelector('main');
    if (!main || document.getElementById('uxPanel')) return;

    const sec = document.createElement('section');
    sec.id = 'uxPanel';
    sec.style.borderTop = '4px solid #17324d';
    sec.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
        <div>
          <h2>ЛР №8 · Измерение количественных UX-метрик</h2>
          <p style="font-size:14px;opacity:.85">Модераторская панель: фиксация помощи, SEQ (1–7), анкета SUS / UMUX-LITE / NPS / CSAT / CES и расчёт сводной таблицы</p>
        </div>
        <div class="actions" style="gap:10px">
          <button type="button" id="uxAssistBtn" style="background:#b45309">Зафиксировать помощь модератора</button>
          <button type="button" id="uxCalcBtn">Рассчитать UX-метрики</button>
          <button type="button" id="uxExportCsvBtn" style="background:#17324d;color:#67e8f9">Экспорт CSV</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:16px;background:#f8fafc;padding:16px;border-radius:12px;border:1px solid #cbd5e1">
        <div style="grid-column:span 6">
          <h3>Оценка лёгкости задачи (SEQ, 1–7)</h3>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:8px">
            <select id="uxSeqScenario" style="width:auto">
              <option value="S1">S1 · Прогноз и карта</option>
              <option value="S2">S2 · История с CSV</option>
              <option value="S3">S3 · Построение прогноза</option>
              <option value="S4">S4 · Климатический отчёт</option>
              <option value="S5">S5 · Добавление метеоролога</option>
            </select>
            <input id="uxSeqVal" type="number" min="1" max="7" value="6" style="width:80px">
            <button type="button" id="uxSaveSeqBtn">Сохранить SEQ</button>
          </div>
          <p id="uxSeqStatus" style="font-size:13px;margin-top:8px;color:#0f766e"></p>
        </div>

        <div style="grid-column:span 6">
          <h3>Итоговая анкета (UMUX-LITE, NPS, CSAT, CES, Likert)</h3>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px">
            <label style="font-size:12px">UMUX-1 (1–7)<input id="uxUmux1" type="number" min="1" max="7" value="6"></label>
            <label style="font-size:12px">UMUX-2 (1–7)<input id="uxUmux2" type="number" min="1" max="7" value="6"></label>
            <label style="font-size:12px">NPS (0–10)<input id="uxNps" type="number" min="0" max="10" value="9"></label>
            <label style="font-size:12px">CSAT (1–5)<input id="uxCsat" type="number" min="1" max="5" value="4"></label>
            <label style="font-size:12px">CES (1–7)<input id="uxCes" type="number" min="1" max="7" value="2"></label>
            <label style="font-size:12px">Likert (1–5)<input id="uxLikert" type="number" min="1" max="5" step="0.1" value="4.3"></label>
          </div>
        </div>

        <div style="grid-column:1/-1">
          <h3>Анкета SUS (10 утверждений, шкала 1–5)</h3>
          <div id="uxSusGrid" style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:8px"></div>
          <div class="actions" style="margin-top:12px">
            <button type="button" id="uxSaveSurveyBtn" style="background:#047857">Сохранить анкету респондента</button>
            <button type="button" id="uxClearStoreBtn" style="background:#991b1b">Очистить UX-базу</button>
          </div>
        </div>
      </div>

      <div id="uxNotice" style="font-weight:bold;color:#0f766e"></div>
      <div id="uxSummaryTable"></div>
    `;
    main.appendChild(sec);

    const susGrid = document.getElementById('uxSusGrid');
    const defaults = [4, 2, 4, 2, 4, 2, 4, 2, 4, 2];
    SUS_QUESTIONS.forEach((q, idx) => {
      const wrap = document.createElement('label');
      wrap.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13px;background:#fff;padding:6px 10px;border-radius:8px;border:1px solid #e2e8f0';
      wrap.innerHTML = `<span>${q}</span><input type="number" class="ux-sus-q" data-idx="${idx}" min="1" max="5" value="${defaults[idx]}" style="width:64px">`;
      susGrid.appendChild(wrap);
    });
  }

  function computeReport() {
    const meteo = window.meteo;
    const logs = (meteo && meteo.state && meteo.state.logs) ? meteo.state.logs : [];
    let runs = [];
    if (meteo && meteo.analyze && logs.length) {
      try { runs = meteo.analyze(logs).runs; } catch {}
    }

    const totalRuns = runs.length;
    const successRuns = runs.filter((r) => r.status === 'success').length;
    const abortedRuns = runs.filter((r) => r.status === 'aborted' || r.status === 'incomplete').length;
    const errorFreeRuns = runs.filter((r) => r.status === 'success' && r.failures === 0).length;
    const totalErrors = runs.reduce((s, r) => s + (r.failures || 0), 0);
    const durationsSec = runs.filter((r) => r.duration_ms != null).map((r) => r.duration_ms / 1000);

    const tsr = totalRuns ? +((successRuns / totalRuns) * 100).toFixed(1) : 0;
    const abandonment = totalRuns ? +((abortedRuns / totalRuns) * 100).toFixed(1) : 0;
    const errorFree = totalRuns ? +((errorFreeRuns / totalRuns) * 100).toFixed(1) : 0;
    const errorRate = totalRuns ? +((totalErrors / totalRuns) * 100).toFixed(1) : 0;
    const errorsPerTask = totalRuns ? +(totalErrors / totalRuns).toFixed(2) : 0;
    const medTime = +median(durationsSec).toFixed(2);

    const surveys = uxStore.sessions;
    const susAvg = surveys.length ? +(surveys.reduce((s, x) => s + x.sus, 0) / surveys.length).toFixed(1) : 0;
    const umuxAvg = surveys.length ? +(surveys.reduce((s, x) => s + x.umux, 0) / surveys.length).toFixed(1) : 0;
    const csatAvg = surveys.length ? +((surveys.reduce((s, x) => s + x.csat, 0) / surveys.length) / 5 * 100).toFixed(1) : 0;
    const cesAvg = surveys.length ? +(surveys.reduce((s, x) => s + x.ces, 0) / surveys.length).toFixed(2) : 0;
    const likertAvg = surveys.length ? +(surveys.reduce((s, x) => s + x.likert, 0) / surveys.length).toFixed(2) : 0;

    let nps = 0;
    if (surveys.length) {
      const prom = surveys.filter((x) => x.nps >= 9).length;
      const detr = surveys.filter((x) => x.nps <= 6).length;
      nps = Math.round(((prom - detr) / surveys.length) * 100);
    }

    const seqVals = surveys.flatMap((x) => Object.values(x.seq || {}));
    const seqAvg = seqVals.length ? +(seqVals.reduce((s, v) => s + v, 0) / seqVals.length).toFixed(2) : 0;
    const assistRate = surveys.length ? +((surveys.filter((x) => x.assisted).length / surveys.length) * 100).toFixed(1) : 0;
    const totalClicksAll = surveys.reduce((s, x) => s + (x.clicks || 0), currentClicks);
    const totalMisclicksAll = surveys.reduce((s, x) => s + (x.misclicks || 0), currentMisclicks);
    const misclickRate = totalClicksAll ? +((totalMisclicksAll / totalClicksAll) * 100).toFixed(2) : 0;

    const rows = [
      ['Task Success Rate (TSR)', `${tsr}%`, '≥ 78%', tsr >= 78 ? 'Good' : 'Needs work'],
      ['Time on Task (медиана)', `${medTime} с`, 'Сравнение с GOMS', 'Info'],
      ['Abandonment rate', `${abandonment}%`, '≤ 20%', abandonment <= 20 ? 'Good' : 'Poor'],
      ['Error-free rate', `${errorFree}%`, '> 80%', errorFree > 80 ? 'Good' : 'Needs work'],
      ['Error rate', `${errorRate}%`, '≤ 10–15%', errorRate <= 15 ? 'Good' : 'Poor'],
      ['Errors per task', `${errorsPerTask}`, '≤ 0,5–1', errorsPerTask <= 0.5 ? 'Good' : 'Needs work'],
      ['Misclick rate', `${misclickRate}%`, '≤ 5%', misclickRate <= 5 ? 'Good' : 'Needs work'],
      ['Assistance rate', `${assistRate}%`, '≤ 10%', assistRate <= 10 ? 'Good' : 'Needs work'],
      ['SUS', `${susAvg}`, '≥ 68 (≥ 80 отл.)', susAvg >= 68 ? 'Good' : 'Needs work'],
      ['UMUX-LITE', `${umuxAvg}`, '≥ 68', umuxAvg >= 68 ? 'Good' : 'Needs work'],
      ['SEQ (1–7)', `${seqAvg}`, '≥ 5,5', seqAvg >= 5.5 ? 'Good' : 'Needs work'],
      ['NPS', `${nps >= 0 ? '+' + nps : nps}`, '> 0 хор., > 30 отл.', nps > 0 ? 'Good' : 'Needs work'],
      ['CSAT', `${csatAvg}%`, '≥ 80%', csatAvg >= 80 ? 'Good' : 'Needs work'],
      ['CES (1–7)', `${cesAvg}`, '≤ 2', cesAvg <= 2 ? 'Good' : 'Needs work'],
      ['Likert (1–5)', `${likertAvg}`, '≥ 4,0', likertAvg >= 4 ? 'Good' : 'Needs work']
    ];

    const host = document.getElementById('uxSummaryTable');
    if (host) {
      host.innerHTML = `<table><thead><tr><th>UX-метрика</th><th>Значение</th><th>Эталон</th><th>Статус</th></tr></thead><tbody>${rows.map((r) => `<tr><td><b>${r[0]}</b></td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('')}</tbody></table>`;
    }
    return { rows, surveys, runs };
  }

  function exportCSV() {
    const header = ['participant', 'sus', 'umux_lite', 'nps', 'csat', 'ces', 'likert', 'assisted', 'clicks', 'misclicks', 'backtracks', 'seq_s1', 'seq_s2', 'seq_s3', 'seq_s4', 'seq_s5'];
    const lines = [header.join(';')];
    for (const s of uxStore.sessions) {
      lines.push([
        s.participant, s.sus, s.umux, s.nps, s.csat, s.ces, s.likert,
        s.assisted ? 1 : 0, s.clicks, s.misclicks, s.backtracks,
        s.seq?.S1 ?? '', s.seq?.S2 ?? '', s.seq?.S3 ?? '', s.seq?.S4 ?? '', s.seq?.S5 ?? ''
      ].join(';'));
    }
    const blob = new Blob(['\ufeff' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ux_metrics_data_lab8.csv';
    a.click();
  }

  function bindEvents() {
    const notice = (txt) => { const el = document.getElementById('uxNotice'); if (el) el.textContent = txt; };

    document.getElementById('uxAssistBtn')?.addEventListener('click', () => {
      currentAssistance = true;
      notice('Зафиксировано обращение за помощью модератора в текущей сессии.');
    });

    document.getElementById('uxSaveSeqBtn')?.addEventListener('click', () => {
      const sc = document.getElementById('uxSeqScenario').value;
      const val = Number(document.getElementById('uxSeqVal').value);
      currentSeq[sc] = Math.min(7, Math.max(1, val || 1));
      const st = document.getElementById('uxSeqStatus');
      if (st) st.textContent = 'Сохранённые SEQ: ' + Object.entries(currentSeq).map(([k, v]) => `${k}=${v}`).join(', ');
    });

    document.getElementById('uxSaveSurveyBtn')?.addEventListener('click', () => {
      const participant = (document.getElementById('participantId')?.value || 'Респондент').trim();
      const susAnswers = [...document.querySelectorAll('.ux-sus-q')].map((i) => Number(i.value) || 3);
      const record = {
        timestamp: new Date().toISOString(),
        participant,
        sus: calcSUS(susAnswers),
        umux: calcUmuxLite(Number(document.getElementById('uxUmux1').value), Number(document.getElementById('uxUmux2').value)),
        nps: Number(document.getElementById('uxNps').value),
        csat: Number(document.getElementById('uxCsat').value),
        ces: Number(document.getElementById('uxCes').value),
        likert: Number(document.getElementById('uxLikert').value),
        assisted: currentAssistance,
        clicks: currentClicks,
        misclicks: currentMisclicks,
        backtracks: currentBacktracks,
        seq: { ...currentSeq }
      };
      uxStore.sessions.push(record);
      saveStore();
      currentAssistance = false;
      currentClicks = 0;
      currentMisclicks = 0;
      currentBacktracks = 0;
      currentSeq = {};
      notice(`Анкета для «${participant}» сохранена (SUS = ${record.sus}, UMUX-LITE = ${record.umux}). Всего анкет: ${uxStore.sessions.length}.`);
      computeReport();
    });

    document.getElementById('uxCalcBtn')?.addEventListener('click', () => {
      computeReport();
      notice('Сводная таблица UX-метрик пересчитана.');
    });

    document.getElementById('uxExportCsvBtn')?.addEventListener('click', exportCSV);

    document.getElementById('uxClearStoreBtn')?.addEventListener('click', () => {
      uxStore.sessions = [];
      saveStore();
      document.getElementById('uxSummaryTable').replaceChildren();
      notice('База анкет UX-метрик очищена.');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { mountUXPanel(); bindEvents(); });
  } else {
    mountUXPanel();
    bindEvents();
  }
  window.lab8UX = { computeReport, exportCSV, uxStore };
})();