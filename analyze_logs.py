"""Анализ JSONL/CSV: py analyze_logs.py demo_logs.jsonl --output analysis.json"""
import argparse
import csv
import json
from collections import defaultdict
from datetime import datetime
from pathlib import Path


def read_logs(path):
    with Path(path).open(encoding='utf-8-sig', newline='') as f:
        if Path(path).suffix.lower() == '.csv':
            return list(csv.DictReader(f, delimiter=';'))
        return [json.loads(s) for s in f if s.strip()]


def milliseconds(value):
    return datetime.fromisoformat(value.replace('Z', '+00:00')).timestamp() * 1000


def analyze(logs):
    groups = defaultdict(list)
    for i, event in enumerate(logs, 1):
        for key in ('session', 'scenario', 'step', 'action', 'result', 'timestamp'):
            if key not in event or event[key] == '':
                raise ValueError(f'Строка {i}: отсутствует {key}')
        milliseconds(event['timestamp'])
        groups[(event['session'], event['scenario'])].append(event)
    runs = []
    for events in groups.values():
        events.sort(key=lambda e: milliseconds(e['timestamp']))
        start = next((e for e in events if e['action'] == 'scenario_start'), None)
        if not start:
            continue
        end = next((e for e in events if e['action'] == 'scenario_end'), None)
        starts, steps, warnings = {}, [], []
        for e in events:
            n = int(e['step'])
            if e['action'] == 'step_start':
                if n in starts:
                    warnings.append(f'Повтор начала шага {n}')
                starts[n] = e
            elif e['action'] == 'step_end':
                if n not in starts:
                    warnings.append(f'Нет начала шага {n}')
                    continue
                s = starts.pop(n)
                steps.append(dict(step=n, action=e.get('expected_action', ''), result=e['result'],
                                  duration_ms=round(milliseconds(e['timestamp']) - milliseconds(s['timestamp']))))
        warnings.extend(f'Незавершённый шаг {n}' for n in starts)
        expected = int(start.get('expected_steps') or 0)
        if end and end['result'] == 'success' and sum(s['result'] == 'success' for s in steps) != expected:
            warnings.append('Число успешных шагов не совпало с ожидаемым')
        runs.append(dict(session=start['session'], scenario=start['scenario'], source=start.get('source'),
                         status=end['result'] if end else 'incomplete', expected_steps=expected,
                         duration_ms=round(milliseconds(end['timestamp']) - milliseconds(start['timestamp'])) if end else None,
                         failures=sum(e['result'] == 'failure' for e in events), steps=steps, warnings=warnings))
    return dict(events=len(logs), runs=runs)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path)
    parser.add_argument('--output', type=Path, default=Path('analysis.json'))
    args = parser.parse_args()
    result = analyze(read_logs(args.input))
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f'Событий: {result["events"]}; прогонов: {len(result["runs"])}; результат: {args.output}')