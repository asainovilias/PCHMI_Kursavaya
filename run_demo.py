"""Воспроизводимый демонстрационный автопрогон Chromium, НЕ тест с испытуемыми.
Установка: py -m pip install playwright python-docx; py -m playwright install chromium
Запуск: py run_demo.py; затем py build_report.py
"""
import csv
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from analyze_logs import analyze, read_logs

ROOT = Path(__file__).resolve().parent


def main():
    checks = []
    def check(name, condition):
        checks.append(dict(check=name, passed=bool(condition)))
        assert condition, name
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport=dict(width=1400, height=1000), accept_downloads=True)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto((ROOT / 'index.html').as_uri())
        page.evaluate("localStorage.clear(); location.reload()")
        page.wait_for_selector('#scenarioButtons button', state='attached')
        page.evaluate("meteo.state.source='reproducible_browser_demo'")
        def click(selector):
            page.wait_for_timeout(80)  # Явная техническая пауза, не модель человеческого времени.
            page.locator(selector).click()
        def start(s):
            click('[data-page="tests"]')
            click(f'[data-scenario="{s}"]')
        def download(selector, name):
            with page.expect_download() as d:
                click(selector)
            d.value.save_as(ROOT / name)
        start('S1')
        click('[data-page="F1"]')
        page.fill('#city', 'Уфа'); page.select_option('#days', '3')
        click('#weatherForm button'); click('#mapButton')
        check('S1: прогноз на три дня, карта, завершение', page.locator('#weather tbody tr').count() == 3 and page.is_visible('#map') and page.evaluate('meteo.state.run===null'))
        page.screenshot(path=str(ROOT / 'screen_F1.png'), full_page=True)
        start('S2'); click('[data-page="F2"]')
        page.fill('#from','2026-10-01'); page.fill('#to','2026-10-07')
        click('#historyForm button'); download('#historyCSV','history_demo.csv')
        check('S2: история за 7 дней и CSV', page.locator('#history tbody tr').count() == 7 and page.evaluate('meteo.state.run===null'))
        start('S3'); click('[data-page="F3"]'); page.select_option('#buildDays','7')
        check('Расчёт без загрузки заблокирован', page.is_disabled('#calculate'))
        click('#loadData'); click('#calculate'); page.fill('#correction','1'); click('#saveForecast')
        click('#reportForm button'); download('#reportCSV','forecast_report_demo.csv')
        check('S3: поправка сохранена, шесть шагов пройдены', page.evaluate('meteo.state.run===null && JSON.parse(localStorage.meteo_db).forecast.values[0]===-7'))
        start('S4'); click('[data-page="F3"]')
        page.select_option('#reportCities',['Уфа','Казань']); page.select_option('#metric',label='Отклонение от нормы')
        click('#reportForm button'); download('#reportCSV','climate_report_demo.csv')
        check('S4: отчёт по двум регионам', page.locator('#report tbody tr').count()==2 and page.evaluate('meteo.state.run===null'))
        page.screenshot(path=str(ROOT / 'screen_F3.png'), full_page=True)
        page.pdf(path=str(ROOT / 'climate_report_demo.pdf'), format='A4', print_background=True)
        start('S5'); click('[data-page="F4"]')
        page.fill('#login','demo_met'); page.fill('#fullName','Елена Смирнова'); page.fill('#password','demo123')
        page.select_option('#newRole','meteorologist'); click('#userForm button')
        check('S5: новый пользователь и права сохранены', page.evaluate("meteo.state.run===null && JSON.parse(localStorage.meteo_db).users.some(u=>u.login==='demo_met'&&u.build&&u.export)"))
        start('S6'); click('[data-page="F6"]'); click('#refreshMonitor'); click('#restart')
        check('S6: сервис online', 'online' in page.inner_text('#monitor') and page.evaluate('meteo.state.run===null'))
        page.screenshot(path=str(ROOT / 'screen_F6.png'), full_page=True)
        # Негативные проверки и независимые незавершённые/прерванные прогоны.
        click('[data-page="F4"]'); page.fill('#login','demo_met'); page.fill('#fullName','Повтор'); page.fill('#password','demo123'); click('#userForm button')
        check('Повторный логин отклонён', 'уже существует' in page.inner_text('#notice'))
        click('[data-page="F1"]'); page.fill('#city','Неизвестный город'); click('#weatherForm button')
        check('Неизвестный город отклонён', 'Регион не найден' in page.inner_text('#notice'))
        click('[data-page="F2"]'); page.fill('#from','2026-10-08'); page.fill('#to','2026-10-01'); click('#historyForm button')
        check('Обратный интервал отклонён', 'не позже' in page.inner_text('#notice'))
        click('[data-page="F7"]'); page.select_option('#role','user'); click('#signIn'); click('[data-page="F4"]')
        check('Пользователь не открывает F4', not page.is_visible('#F4') and 'недоступен' in page.inner_text('#notice'))
        start('S1'); click('#abort')
        start('S2')  # Оставляем без окончания для проверки анализатора.
        logs=page.evaluate('meteo.state.logs')
        scenarios=page.evaluate('meteo.scenarios')
        (ROOT/'demo_logs.jsonl').write_text(''.join(json.dumps(e,ensure_ascii=False)+'\n' for e in logs),encoding='utf-8')
        headers=sorted(set().union(*(e.keys() for e in logs)))
        with (ROOT/'demo_logs.csv').open('w',encoding='utf-8-sig',newline='') as f:
            writer=csv.DictWriter(f,fieldnames=headers,delimiter=';');writer.writeheader();writer.writerows(logs)
        result=analyze(logs)
        check('Python JSONL и CSV дают одинаковый анализ', result==analyze(read_logs(ROOT/'demo_logs.csv')))
        browser_result=page.evaluate('(logs)=>meteo.analyze(logs)',logs)
        check('Python и JS: одинаковые сценарии и длительности', [(r['scenario'],r['duration_ms']) for r in result['runs']]==[(r['scenario'],r['duration_ms']) for r in browser_result['runs']])
        check('Нет двойного учёта итогового времени', all(sum(s['duration_ms'] for s in r['steps'])<=r['duration_ms'] for r in result['runs'] if r['duration_ms'] is not None))
        check('Шесть успешных сценариев, один прерван, один незавершён', sum(r['status']=='success' for r in result['runs'])==6 and any(r['status']=='aborted' for r in result['runs']) and any(r['status']=='incomplete' for r in result['runs']))
        click('[data-page="tests"]')
        # Реальный импорт обоих форматов через интерфейс.
        for ext in ['jsonl','csv']:
            page.set_input_files('#logFile',str(ROOT/f'demo_logs.{ext}'))
            page.wait_for_function('meteo.state.analysis!==null')
            page.wait_for_timeout(100)
            check('UI импорт '+ext, page.locator('#analysis h3').count()==8)
        download('#exportJSONL','ui_export.jsonl')
        download('#exportCSV','ui_export.csv')
        check('Экспорт интерфейса читается анализатором',len(read_logs(ROOT/'ui_export.jsonl'))==len(read_logs(ROOT/'ui_export.csv')))
        # Некорректный файл, RFC4180 и проба защиты HTML.
        check('CSV с кавычками/точкой с запятой/переносами', page.evaluate('meteo.parseCSV(\'a;b\\r\\n"x;y";"z""q\\nline"\\r\\n\')[0].b')=='z"q\nline')
        check('Анализатор отклоняет плохую схему', page.evaluate('(()=>{try{meteo.analyze([{}]);return false}catch{return true}})()'))
        page.set_viewport_size(dict(width=390,height=844)); page.screenshot(path=str(ROOT/'screen_mobile.png'),full_page=True)
        check('Мобильная ширина без горизонтального скролла',page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        check('Нет JavaScript исключений', not errors)
        (ROOT/'analysis.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
        (ROOT/'scenarios.json').write_text(json.dumps(scenarios,ensure_ascii=False,indent=2),encoding='utf-8')
        (ROOT/'test_results.json').write_text(json.dumps(dict(kind='reproducible_demonstration_not_human_study',browser=browser.version,technical_pause_ms=80,checks=checks,js_errors=errors),ensure_ascii=False,indent=2),encoding='utf-8')
        browser.close()
        print(f'Проверок успешно: {len(checks)}. Это демонстрационный автопрогон, не испытания с людьми.')

if __name__=='__main__':
    main()