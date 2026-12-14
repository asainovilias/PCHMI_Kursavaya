'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function readStore(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
const roles={user:'Пользователь',meteorologist:'Метеоролог',admin:'Администратор'};
const state={role:'user',session:crypto.randomUUID(),suiteId:null,suiteQueue:[],suiteTotal:0,suiteIndex:0,logs:readStore('meteo_logs',[]),run:null,step:0,analysis:null,history:[],report:[],loaded:false,forecast:[],online:false,source:'interactive',timerStart:0,stepStart:0,timerRaf:null};
const db=readStore('meteo_db',{users:[{login:'anna',name:'Анна Петрова',role:'user',build:false,export:true},{login:'elena_m',name:'Елена Смирнова',role:'meteorologist',build:true,export:true},{login:'admin',name:'Администратор',role:'admin',build:false,export:true}],stations:['Уфа-01','Казань-02'],content:'Данные станции Уфа-01 требуют проверки.'});
const pages=[['F1','Погода'],['F2','История'],['F3','Прогнозы'],['F4','Пользователи'],['F5','Станции'],['F6','Мониторинг'],['F7','Профиль'],['F8','Справка'],['tests','Тестирование']];
const step=(text,action,ops)=>({text,action,ops});
const scenarios=[
{id:'S1',title:'Прогноз и карта',goal:'Получить прогноз погоды для г. Уфа на 3 дня и открыть карту осадков',role:'user',steps:[step('Открыть F1 «Погода»','navigate_F1',{H:1,M:1,P:1,B:1}),step('Ввести «Уфа», выбрать 3 дня и показать прогноз','show_forecast',{H:2,M:1,P:3,B:3,K:3}),step('Открыть карту осадков','show_map',{M:1,P:1,B:1})]},
{id:'S2',title:'История с CSV',goal:'Сформировать историческую выборку по г. Уфа за 01–07.10.2026 и выгрузить её в CSV',role:'user',steps:[step('Открыть F2 «История»','navigate_F2',{H:1,M:1,P:1,B:1}),step('Выбрать Уфу, 01–07.10.2026, показать историю','show_history',{H:2,M:2,P:4,B:4,K:20}),step('Экспортировать историю в CSV','export_history',{M:1,P:1,B:1})]},
{id:'S3',title:'Построение прогноза',goal:'Загрузить данные станций, рассчитать прогноз на 7 дней с поправкой +1 °C, сохранить и выгрузить отчёт в CSV',role:'meteorologist',steps:[step('Открыть F3 «Прогнозы»','navigate_F3',{H:1,M:1,P:1,B:1}),step('Выбрать Уфу и 7 дней, загрузить данные станций','load_data',{M:1,P:3,B:3}),step('Рассчитать прогноз и изучить таблицу','calculate_forecast',{M:2,P:1,B:1}),step('Внести поправку +1 °C и сохранить','save_forecast',{H:2,M:1,P:2,B:2,K:1}),step('Сформировать отчёт по выбранному периоду','make_report',{M:1,P:1,B:1}),step('Экспортировать отчёт в CSV (PDF — отдельная печать)','export_report',{M:1,P:1,B:1})]},
{id:'S4',title:'Климатический отчёт',goal:'Сформировать климатический отчёт по отклонению от нормы за 2026 год для Уфы и Казани и экспортировать в CSV',role:'meteorologist',steps:[step('Открыть F3 «Прогнозы»','navigate_F3',{H:1,M:1,P:1,B:1}),step('Выбрать 2026 год, Уфу и Казань, отклонение от нормы; сформировать','make_report',{H:2,M:2,P:5,B:5,K:20}),step('Экспортировать отчёт в CSV; для PDF доступна печать','export_report',{M:1,P:1,B:1})]},
{id:'S5',title:'Добавление метеоролога',goal:'Зарегистрировать нового сотрудника с ролью «Метеоролог» и правами расчёта и экспорта',role:'admin',steps:[step('Открыть F4 «Пользователи»','navigate_F4',{H:1,M:1,P:1,B:1}),step('Ввести demo_met, Елена Смирнова, demo123; роль Метеоролог, права расчёта/экспорта; добавить','add_user',{H:2,M:2,P:7,B:7,K:29})]},
{id:'S6',title:'Мониторинг и восстановление',goal:'Проверить состояние служб мониторинга и восстановить сбор данных до статуса online',role:'admin',steps:[step('Открыть F6 «Мониторинг»','navigate_F6',{H:1,M:1,P:1,B:1}),step('Обновить мониторинг, проверить CPU и задержку станции','view_monitor',{M:2,P:1,B:1}),step('Перезапустить сбор и убедиться в состоянии online','restart_service',{M:2,P:1,B:1})]}
];
function persist(){try{localStorage.setItem('meteo_db',JSON.stringify(db))}catch{note('Не удалось сохранить данные браузера. Экспортируйте данные вручную.')}}
function note(text){$('#notice').textContent=text}
function getParticipant(){return ($('#participantId')?.value||'').trim()||'Без имени'}
function startLiveTimer(){
  stopLiveTimer();
  state.timerStart=performance.now();
  state.stepStart=state.timerStart;
  if($('#liveTimer'))$('#liveTimer').textContent='0.000';
  const tick=()=>{
    if(!state.run)return;
    const sec=((performance.now()-state.timerStart)/1000).toFixed(3);
    if($('#liveTimer'))$('#liveTimer').textContent=sec;
    if($('#guideTimer'))$('#guideTimer').textContent=sec+' с';
    state.timerRaf=requestAnimationFrame(tick);
  };
  state.timerRaf=requestAnimationFrame(tick);
}
function stopLiveTimer(){
  if(state.timerRaf){cancelAnimationFrame(state.timerRaf);state.timerRaf=null;}
}
function log(action,result='success',extra={}){
  const e={session:state.session,suite_id:state.suiteId||'',participant:getParticipant(),scenario:state.run?.id||'manual',step:state.run?state.step+1:0,action,result,timestamp:new Date().toISOString(),elapsed_ms:state.timerStart?Math.round(performance.now()-state.timerStart):0,actor_role:state.role,source:state.source,...extra};
  state.logs.push(e);
  try{localStorage.setItem('meteo_logs',JSON.stringify(state.logs))}catch{note('Хранилище переполнено. Экспортируйте журнал; текущие события остаются в памяти.')}
  renderLogs();
  return e;
}
function action(name,fn){try{const outcome=fn();if(outcome===false)return;log(name);advance(name)}catch(e){log(name,'failure',{reason:e.message});note(e.message)}}
function fail(name,message){log(name,'failure',{reason:message});note(message);return false}
function can(p){return ['F1','F2','F7','F8','tests'].includes(p)||(p==='F3'&&state.role==='meteorologist')||(['F4','F5','F6'].includes(p)&&state.role==='admin')}
function requireRole(role){if(state.role!==role)throw Error('Недостаточно прав: требуется '+roles[role])}
function refreshRole(){ $('#roleLabel').textContent=roles[state.role];$('#role').value=state.role;$$('nav button').forEach(b=>{b.dataset.allowed=can(b.dataset.page);b.title=can(b.dataset.page)?'Открыть раздел':'Требуется другая роль'}) }
function go(p,silent=false){
  if(!can(p))return fail('navigate_'+p,'Раздел недоступен этой роли. Выберите роль в F7.');
  pages.forEach(([id])=>$('#'+id).hidden=id!==p);
  $$('nav button').forEach(b=>b.setAttribute('aria-current',b.dataset.page===p?'page':'false'));
  if(!silent){
    log('navigate_'+p);
    advance('navigate_'+p);
  }
}
function guide(){
  const sc=state.run;
  if(!sc){$('#guide').hidden=true;return}
  const elapsed=((performance.now()-state.timerStart)/1000).toFixed(3);
  const suitePrefix=state.suiteId?`[Тест ${state.suiteIndex}/${state.suiteTotal}] `:'';
  $('#guide').hidden=false;
  $('#guide').innerHTML=`<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap"><div style="flex:1 1 560px;min-width:0"><div style="font-size:13px;color:#67e8f9;margin-bottom:4px;word-break:break-word"><b>Общая цель (${sc.id} · ${esc(sc.title)}):</b> ${esc(sc.goal)}</div><div style="word-break:break-word">${suitePrefix}<b>${esc(getParticipant())}</b> (${roles[sc.role]}) · <b>шаг ${state.step+1}/${sc.steps.length}:</b> ${esc(sc.steps[state.step].text)}</div></div><span style="background:#0f766e;padding:6px 14px;border-radius:8px;font-variant-numeric:tabular-nums;white-space:nowrap;flex-shrink:0">⏱ <b id="guideTimer">${elapsed} с</b></span></div>`;
}
function exportLogsFiles(prefix='weather_log'){
  const safePart=getParticipant().replace(/[^a-zA-Zа-яА-Я0-9_-]+/g,'_');
  const stamp=new Date().toISOString().replace(/[:.]/g,'-').slice(0,19);
  const base=`${prefix}_${safePart}_${stamp}`;
  download(base+'.jsonl',state.logs.map(x=>JSON.stringify(x)).join('\n')+'\n','application/x-ndjson');
  setTimeout(()=>download(base+'.csv','\ufeff'+csv([logHeaders,...state.logs.map(e=>logHeaders.map(k=>e[k]??''))]),'text/csv'),250);
}
function advance(name){
  if(!state.run||state.run.steps[state.step].action!==name)return;
  const now=performance.now();
  const stepDur=Math.round(now-state.stepStart);
  log('step_end','success',{expected_action:name,step_duration_ms:stepDur});
  state.step++;
  if(state.step===state.run.steps.length){
    const totalDur=Math.round(now-state.timerStart);
    log('scenario_end','success',{step:0,total_duration_ms:totalDur});
    stopLiveTimer();
    if($('#liveTimer'))$('#liveTimer').textContent=(totalDur/1000).toFixed(3);
    const finishedId=state.run.id;
    state.run=null;
    if(state.suiteId && state.suiteQueue.length>0){
      const nextSc=state.suiteQueue.shift();
      state.suiteIndex++;
      startScenario(nextSc,true);
      note(`Сценарий ${finishedId} завершён за ${(totalDur/1000).toFixed(3)} с. Таймер обнулён — выполняйте ${nextSc.id} (${state.suiteIndex}/${state.suiteTotal}).`);
      return;
    }
    if(state.suiteId && state.suiteQueue.length===0){
      const completedSuite=state.suiteId;
      state.suiteId=null;
      state.suiteTotal=0;
      state.suiteIndex=0;
      guide();
      go('tests',true);
      try{displayAnalysis(analyze(state.logs))}catch{}
      exportLogsFiles('full_test_logs');
      note(`Полное тестирование (${completedSuite}) для «${getParticipant()}» завершено! Последний сценарий ${finishedId}: ${(totalDur/1000).toFixed(3)} с. Логи (JSONL и CSV) скачаны автоматически.`);
      return;
    }
    note(`Сценарий ${finishedId} завершён (${getParticipant()}). Время выполнения: ${(totalDur/1000).toFixed(3)} с.`);
  }else{
    state.stepStart=now;
    log('step_start','started');
  }
  guide();
}
function abort(clearSuite=true){
  if(state.run){
    const now=performance.now();
    log('step_end','aborted',{step_duration_ms:Math.round(now-state.stepStart)});
    log('scenario_end','aborted',{step:0,total_duration_ms:Math.round(now-state.timerStart)});
    stopLiveTimer();
    state.run=null;
    guide();
  }
  if(clearSuite){
    state.suiteId=null;
    state.suiteQueue=[];
    state.suiteTotal=0;
    state.suiteIndex=0;
  }
}
function resetFormsState(){
  state.loaded=false;
  state.forecast=[];
  state.history=[];
  state.report=[];
  state.online=false;
  $('#calculate').disabled=true;
  $('#saveForecast').disabled=true;
  $('#historyCSV').disabled=true;
  $('#reportCSV').disabled=true;
  $('#printReport').disabled=true;
  $('#map').hidden=true;
  ['weather','history','buildResult','report'].forEach(id=>$('#'+id).replaceChildren());
}
function startScenario(sc,inSuite=false){
  abort(!inSuite);
  state.role=sc.role;
  state.session=crypto.randomUUID();
  state.run=sc;
  state.step=0;
  resetFormsState();
  refreshRole();
  startLiveTimer();
  log('scenario_start','started',{step:0,expected_steps:sc.steps.length});
  log('step_start','started');
  guide();
  if(!inSuite){
    note(`Задание ${sc.id} запущено (${getParticipant()}). Цель: ${sc.goal}.`);
  }
}
function startFullSuite(){
  abort(true);
  state.suiteId=crypto.randomUUID();
  state.suiteQueue=scenarios.slice(1);
  state.suiteTotal=scenarios.length;
  state.suiteIndex=1;
  const firstSc=scenarios[0];
  startScenario(firstSc,true);
  note(`Полное тестирование запущено (${getParticipant()}): сценарий 1/${state.suiteTotal} (${firstSc.id}). Цель: ${firstSc.goal}.`);
}
function table(rows,headers){return '<table><thead><tr>'+headers.map(x=>`<th scope="col">${esc(x)}</th>`).join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>`<td>${esc(x)}</td>`).join('')+'</tr>').join('')+'</tbody></table>'}
function chart(values){if(!values.length)return '';const min=Math.min(...values)-1,max=Math.max(...values)+1;return `<svg viewBox="0 0 600 150" role="img" aria-label="График изменения температуры: ${esc(values.join(', '))}"><polyline fill="none" stroke="#0f766e" stroke-width="3" points="${values.map((v,i)=>`${20+i*560/Math.max(values.length-1,1)},${130-110*(v-min)/(max-min)}`).join(' ')}"/><text x="20" y="18">${min.toFixed(1)} … ${max.toFixed(1)} °C</text></svg>`}
function download(name,text,type='text/plain'){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
const csvCell=x=>'"'+String(x??'').replace(/"/g,'""')+'"';
function csv(rows){return rows.map(r=>r.map(csvCell).join(';')).join('\r\n')+'\r\n'}
function forecast(city,days){const base={Уфа:-8,Казань:-6,Москва:-2}[city];return Array.from({length:+days},(_,i)=>+(base+i*1.7).toFixed(1))}
function validDates(from,to){if(!from||!to||from>to)throw Error('Начало периода должно быть не позже окончания.');const n=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;if(n>366)throw Error('Выберите период не длиннее 366 дней.');return n}
$('#weatherForm').onsubmit=e=>{e.preventDefault();action('show_forecast',()=>{const city=$('#city').value.trim(),u=$('#units').value;if(!['Уфа','Казань','Москва'].includes(city))throw Error('Регион не найден. Доступны Уфа, Казань, Москва.');const vals=forecast(city,$('#days').value),convert=v=>u==='F'?v*9/5+32:v;const cards=vals.slice(0,3).map((v,i)=>`<article class="card"><h3>${['Утро / День 1','День / День 2','Вечер / День 3'][i]||`${i+1}-й день`}</h3><p><b>${convert(v).toFixed(1)}°${u}</b> · ${['Облачно','Ясно','Снег'][i%3]}</p><p>Ветер ${(3+i*0.5).toFixed(1)} м/с · влажность ${72+i*2}%</p></article>`).join('');$('#weather').innerHTML=`<div class="hero-summary" style="grid-column:1/-1"><strong class="temperature hero-temp">${convert(vals[0]).toFixed(1)}°${u}</strong><p>${esc(city)} · влажность 74% · ветер 3.2 м/с · давление 752 мм рт. ст.</p></div>`+cards+table(vals.map((v,i)=>[`${i+1}-й день`,convert(v).toFixed(1)+'°'+u,['Облачно','Ясно','Снег'][i%3]]),['Период','Температура','Состояние'])+`<div style="grid-column:1/-1">${chart(vals)}</div>`})};
$('#mapButton').onclick=()=>action('show_map',()=>{$('#map').hidden=false});
$('#historyForm').onsubmit=e=>{e.preventDefault();action('show_history',()=>{const n=validDates($('#from').value,$('#to').value),base=Date.parse($('#from').value);state.history=Array.from({length:n},(_,i)=>[new Date(base+i*86400000).toISOString().slice(0,10),$('#historyCity').value,(-4+(i%15)*.8).toFixed(1),70+i%15]);$('#history').innerHTML=table(state.history,['Дата','Регион','Температура, °C','Влажность, %'])+`<div style="grid-column:1/-1">${chart(state.history.map(r=>+r[2]))}</div>`;$('#historyCSV').disabled=false})};
$('#historyCSV').onclick=()=>action('export_history',()=>{if(!state.history.length)throw Error('Сначала покажите историю');download('history.csv','\ufeff'+csv([['date','region','temp_c','humidity'],...state.history]),'text/csv')});
function invalidateHistory(){state.history=[];$('#historyCSV').disabled=true;$('#history').replaceChildren()}
['from','to','historyCity'].forEach(id=>$('#'+id).onchange=invalidateHistory);
function invalidateForecast(){state.loaded=false;state.forecast=[];$('#calculate').disabled=true;$('#saveForecast').disabled=true;$('#buildResult').replaceChildren()}
['buildCity','buildDays'].forEach(id=>$('#'+id).onchange=invalidateForecast);
$('#loadData').onclick=()=>action('load_data',()=>{requireRole('meteorologist');state.loaded=true;$('#calculate').disabled=false;note('Загружен синтетический набор станций для '+$('#buildCity').value)});
function drawForecast(){const c=+$('#correction').value;$('#buildResult').innerHTML=table(state.forecast.map((v,i)=>[i+1,(v+c).toFixed(1)]),['День','Температура с поправкой, °C'])+`<div style="grid-column:1/-1">${chart(state.forecast.map(v=>v+c))}</div>`}
$('#calculate').onclick=()=>action('calculate_forecast',()=>{requireRole('meteorologist');if(!state.loaded)throw Error('Сначала загрузите данные');state.forecast=forecast($('#buildCity').value,$('#buildDays').value);$('#saveForecast').disabled=false;drawForecast()});
$('#correction').oninput=()=>{if(state.forecast.length&&$('#correction').checkValidity()&&$('#correction').value!=='')drawForecast()};
$('#saveForecast').onclick=()=>action('save_forecast',()=>{requireRole('meteorologist');if(!state.forecast.length)throw Error('Сначала рассчитайте прогноз');if(!$('#correction').checkValidity()||$('#correction').value==='')throw Error('Поправка должна быть от −10 до 10 с шагом 0.5');db.forecast={city:$('#buildCity').value,values:state.forecast.map(v=>v+ +$('#correction').value),saved_at:new Date().toISOString()};persist();drawForecast();note('Прогноз сохранён в localStorage')});
$('#reportForm').onsubmit=e=>{e.preventDefault();action('make_report',()=>{requireRole('meteorologist');const n=validDates($('#reportFrom').value,$('#reportTo').value),cities=[...$('#reportCities').selectedOptions].map(o=>o.value);if(!cities.length)throw Error('Выберите хотя бы один регион');state.report=cities.map(c=>{const mean=+(forecast(c,3).reduce((a,b)=>a+b,0)/3+n/366).toFixed(2);return [c,mean,(mean+5).toFixed(2)]});$('#report').innerHTML=`<div style="grid-column:1/-1"><h2>Демонстрационный климатический отчёт</h2><p>${esc($('#reportFrom').value)} — ${esc($('#reportTo').value)}; ${esc($('#metric').value)}. Расчёт синтетический.</p></div>`+table(state.report,['Регион','Средняя температура, °C','Отклонение от условной нормы −5 °C'])+`<div style="grid-column:1/-1">${chart(state.report.map(r=>+r[$('#metric').selectedIndex+1]))}</div>`;$('#reportCSV').disabled=false;$('#printReport').disabled=false})};
['reportFrom','reportTo','reportCities','metric'].forEach(id=>$('#'+id).onchange=()=>{state.report=[];$('#report').replaceChildren();$('#reportCSV').disabled=true;$('#printReport').disabled=true});
$('#reportCSV').onclick=()=>action('export_report',()=>{requireRole('meteorologist');if(!state.report.length)throw Error('Сначала сформируйте отчёт');download('report.csv','\ufeff'+csv([['region','mean_temp_c','anomaly_c'],...state.report]),'text/csv')});
$('#printReport').onclick=()=>action('print_report',()=>{requireRole('meteorologist');window.print()});
function users(){ $('#users').innerHTML=table(db.users.map(u=>[u.login,u.name,roles[u.role],`Расчёт: ${u.build?'да':'нет'}, экспорт: ${u.export?'да':'нет'}`]),['Логин','Ф.И.О.','Роль','Права']); }
$('#userForm').onsubmit=e=>{e.preventDefault();action('add_user',()=>{requireRole('admin');const login=$('#login').value.trim();if(db.users.some(u=>u.login===login))throw Error('Логин уже существует');if(!$('#fullName').value.trim())throw Error('Введите Ф.И.О.');db.users.push({login,name:$('#fullName').value.trim(),role:$('#newRole').value,build:$('#rightBuild').checked,export:$('#rightExport').checked});persist();users();$('#password').value='';note('Сотрудник добавлен. Пароль не сохранялся.')})};
function stations(){$('#stations').innerHTML=table(db.stations.map(n=>[n,'Учебная станция']),['Название','Тип']);$('#contentText').value=db.content}
$('#stationForm').onsubmit=e=>{e.preventDefault();action('add_station',()=>{requireRole('admin');const n=$('#stationName').value.trim();if(!n)throw Error('Введите название');if(db.stations.includes(n))throw Error('Такая станция уже есть');db.stations.push(n);persist();stations()})};
$('#saveContent').onclick=()=>action('save_content',()=>{requireRole('admin');db.content=$('#contentText').value;persist();note('Справочное сообщение сохранено')});
function monitor(){$('#monitor').innerHTML=table([['Сбор данных',state.online?'online':'warning',state.online?'Казань-02: данные поступают':'Казань-02: задержка 15 мин'],['CPU (синтетический)','42%','норма'],['Ошибки текущей сессии',state.logs.filter(e=>e.session===state.session&&e.result==='failure').length,'журнал интерфейса']],['Метрика','Состояние','Подробности'])}
$('#refreshMonitor').onclick=()=>action('view_monitor',()=>{requireRole('admin');monitor()});
$('#restart').onclick=()=>action('restart_service',()=>{requireRole('admin');state.online=true;monitor();note('Учебный сервис восстановлен. Состояние online.')});
$('#backup').onclick=()=>action('backup_data',()=>{requireRole('admin');download('meteo_backup.json',JSON.stringify(db,null,2),'application/json')});
$('#signIn').onclick=()=>{abort(true);state.role=$('#role').value;state.session=crypto.randomUUID();refreshRole();log('sign_in');go('F1');note('Демонстрационная роль активна')};
$('#signOut').onclick=()=>{abort(true);log('sign_out');state.role='user';state.session=crypto.randomUUID();refreshRole();go('F1')};
function renderLogs(){$('#logView').textContent=state.logs.slice(-12).map(x=>JSON.stringify(x)).join('\n')}
const logHeaders=['session','suite_id','participant','scenario','step','action','result','timestamp','elapsed_ms','step_duration_ms','total_duration_ms','actor_role','source','expected_steps','expected_action','reason'];
$('#exportJSONL').onclick=()=>download('weather_log.jsonl',state.logs.map(x=>JSON.stringify(x)).join('\n')+'\n','application/x-ndjson');
$('#exportCSV').onclick=()=>download('weather_log.csv','\ufeff'+csv([logHeaders,...state.logs.map(e=>logHeaders.map(k=>e[k]??''))]),'text/csv');
function parseCSV(text){const rows=[];let row=[],cell='',quoted=false;text=text.replace(/^\ufeff/,'');for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}else if(c===';'&&!quoted){row.push(cell);cell=''}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(Boolean))rows.push(row);row=[];cell=''}else cell+=c}if(quoted)throw Error('Незакрытая кавычка CSV');if(cell||row.length){row.push(cell);rows.push(row)}if(!rows.length)throw Error('Пустой CSV');const head=rows.shift();return rows.map(r=>Object.fromEntries(head.map((h,i)=>[h,r[i]??''])))}
function analyze(logs){if(!Array.isArray(logs)||!logs.length)throw Error('Журнал пуст');const groups=new Map();for(const [i,e] of logs.entries()){for(const k of ['session','scenario','step','action','result','timestamp'])if(e[k]===undefined||e[k]==='')throw Error(`Строка ${i+1}: отсутствует ${k}`);if(!Number.isFinite(Date.parse(e.timestamp)))throw Error(`Строка ${i+1}: неверный timestamp`);const key=JSON.stringify([e.session,e.scenario]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e)}const runs=[];for(const es of groups.values()){es.sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));const first=es.find(e=>e.action==='scenario_start');if(!first)continue;const last=es.find(e=>e.action==='scenario_end'),starts=new Map(),steps=[],warnings=[];for(const e of es){const n=+e.step;if(e.action==='step_start'){if(starts.has(n))warnings.push('Повтор начала шага '+n);starts.set(n,e)}if(e.action==='step_end'){const s=starts.get(n);if(!s){warnings.push('Нет начала шага '+n);continue}const dur=e.step_duration_ms!==undefined&&e.step_duration_ms!==''?+e.step_duration_ms:(Date.parse(e.timestamp)-Date.parse(s.timestamp));steps.push({step:n,action:e.expected_action||'',result:e.result,duration_ms:dur});starts.delete(n)}}for(const n of starts.keys())warnings.push('Незавершённый шаг '+n);const expected=+first.expected_steps||0;if(last?.result==='success'&&steps.filter(s=>s.result==='success').length!==expected)warnings.push('Число успешных шагов не совпало с ожидаемым');const totalDur=last?(last.total_duration_ms!==undefined&&last.total_duration_ms!==''?+last.total_duration_ms:(Date.parse(last.timestamp)-Date.parse(first.timestamp))):null;runs.push({session:first.session,participant:first.participant||'—',scenario:first.scenario,source:first.source,status:last?.result||'incomplete',duration_ms:totalDur,expected_steps:expected,failures:es.filter(e=>e.result==='failure').length,steps,warnings})}return {events:logs.length,runs}}
function displayAnalysis(result){state.analysis=result;$('#analysis').innerHTML=table(result.runs.map(r=>[r.participant,r.scenario,r.status,r.duration_ms===null?'не завершён':(r.duration_ms/1000).toFixed(3)+' с',r.failures,r.warnings.join('; ')]),['Испытуемый','Сценарий','Статус','Время сценария','Ошибки','Замечания'])+result.runs.map(r=>`<div class="card"><h3>${esc(r.participant)} · ${esc(r.scenario)}</h3>`+table(r.steps.map(s=>[s.step,s.action,s.result,(s.duration_ms/1000).toFixed(3)+' с']),['Шаг','Действие','Результат','Время шага'])+`</div>`).join('')}
$('#analyzeCurrent').onclick=()=>{try{displayAnalysis(analyze(state.logs))}catch(e){note(e.message)}};
$('#logFile').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;const text=(await f.text()).replace(/^\ufeff/,'');const logs=f.name.toLowerCase().endsWith('.csv')?parseCSV(text):text.trim().split(/\r?\n/).map((s,i)=>{try{return JSON.parse(s)}catch{throw Error('Ошибка JSONL в строке '+(i+1))}});displayAnalysis(analyze(logs));note('Файл проанализирован. Текущий журнал не изменён.')}catch(err){note('Ошибка анализа: '+err.message)}};
$('#exportAnalysis').onclick=()=>{if(!state.analysis)return note('Сначала выполните анализ');download('log_analysis.json',JSON.stringify(state.analysis,null,2),'application/json')};
if($('#runFullSuite'))$('#runFullSuite').onclick=()=>startFullSuite();
for(const sc of scenarios){const a=document.createElement('article');a.className='card';a.innerHTML=`<b>${sc.id} · ${sc.title}</b><p style="font-size:14px;color:#0f766e"><b>Цель:</b> ${esc(sc.goal)}</p><p>${roles[sc.role]} · ${sc.steps.length} шагов</p><ol>${sc.steps.map(s=>`<li>${esc(s.text)}</li>`).join('')}</ol><button data-scenario="${sc.id}">Запустить ${sc.id}</button>`;a.querySelector('button').onclick=()=>startScenario(sc,false);$('#scenarioButtons').append(a)}
$('#abort').onclick=()=>{abort(true);note('Активный сценарий (и пакетное тестирование) прерваны; это отражено в журнале')};
if($('#clearLogs'))$('#clearLogs').onclick=()=>{abort(true);state.logs=[];localStorage.removeItem('meteo_logs');renderLogs();$('#analysis').replaceChildren();if($('#liveTimer'))$('#liveTimer').textContent='0.000';note('Журнал очищен')};
for(const [id,name] of pages){const b=document.createElement('button');b.textContent=id+' · '+name;b.dataset.page=id;b.onclick=()=>go(id);$('#nav').append(b)}
$$('form').forEach(f=>f.addEventListener('invalid',()=>log('validation','failure',{reason:'invalid_form',form:f.id}),true));
users();stations();monitor();refreshRole();renderLogs();
window.meteo={state,scenarios,analyze,parseCSV,go,startScenario,startFullSuite};
