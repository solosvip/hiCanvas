#!/usr/bin/env python3
"""开 PR 前拷问：一个 PR 问一次，对着它要带进 main 的全部改动逐条答，回答写在 PR 说明的「拷问」一节。

问什么、怎么算答全只写在这里，三处用它：
- AI 自己跑：python3 scripts/guard/pr_review.py 列出这条分支改了哪些代码、要答哪几问；
  后面跟一个说明文件，就核对里面答全没有（退出码 0 是答全了）。
- 会话钩子 hook_commit_review.py：AI 开 PR 时，说明里没答全就先拦下，把问题摆出来。
- 检查入口 scripts/check.py：GitHub 上查 PR 时现取 PR 说明来核对，没答全就不通过、合不进 main。
  哪家 AI 开的、命令写在脚本里还是循环里，都过这一关。

怎么算答全：每问单独一行「### 题号」开头，答在它下面；每条要有实在的字，不能几条写成一样，不能带出本机路径和密钥
（PR 说明别人看得到）；第 1 问要点到每个改动的代码文件。没动代码的 PR（文档、工单、图片）只问有没有写进不该公开的东西。

哪些不问：脚本百分百判得出的。没有文件刚过「只许变短线」的，不问行数；guard.json 的 script_checked 登记了有检查代替的，
改动都落在它管得到的地方就不问。剩下的一字不改照样问；判不准的不靠脚本猜。不问的那几问题号空着，别的题号不跟着变。

为什么要它：行数检查只守得住底线，一个 300 行的文件管了三件事它看不出来；
而「改完自己检查一下」这种靠 AI 自觉的环节，实测都会衰减到 0——所以由机器在合进 main 之前问一遍。
"""
from __future__ import annotations

import json
import os
import re
import sys
from typing import Dict, List, NamedTuple, Optional, Tuple

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # 用 python3 -I 启动时也找得到同目录的模块

import guard_config  # noqa: E402
from commit_rules import SECRET_PATTERNS  # noqa: E402
from file_lines import Change, collect_changes, describe_change  # noqa: E402
from guard_config import BOUNDARIES, INTERFACE  # noqa: E402
from guard_git import has_commit, parse_name_status, run_git, toplevel, try_git  # noqa: E402

COMMAND = 'python3 scripts/guard/pr_review.py'
MAIN = 'main'
SHORTEST_ANSWER = 8   # 一条回答至少几个字（不算标点空格）：「是」「没有」「已检查」都不够
NAME_EACH_UP_TO = 20  # 改动的代码文件不超过这么多个，第 1 问要一个个点名；再多的，说到它所在的文件夹也算
SHOWN_FILES = 30      # 屏幕上最多列几个文件
PRIVACY = '有没有把密钥、密码、个人信息、正式环境的地址、本机的完整路径写进代码、文档或数据？'

_SECTION = re.compile(r'\s*(?:#{1,6}\s+|(?:<details>\s*)?<summary>)\s*(?:开 PR 前)?拷问')
_NUMBER = re.compile(r'\s*#{2,6}\s*(?:第\s*)?(\d+)(?!\d)')
_NEXT_SECTION = re.compile(r'\s*(?:#{1,2}\s|</details>)')
_NOT_ANSWER = re.compile(r'<[^>]*>|🤖.*')  # 网页标签、工具自动加的署名不算回答
_LOCAL_PATH = re.compile(r'(?:/Users|/home|[A-Za-z]:\\Users)[/\\](?!runner\b)[\w.-]+')  # runner 是 GitHub 检查机上的，不算


class Brought(NamedTuple):
    """一个 PR 要带进 main 的东西"""
    code: List[str]    # 改了哪些代码文件（删掉的不算）
    lines: List[str]   # 给人看的，一个文件一行：「src/a.py：100 → 120 行」
    asked: Dict[int, str]      # 要答哪几问：题号 → 问题；什么都没改就是空的
    by_script: List[str] = []  # 脚本已经在查、不用答的，给人看


# ── 改了什么、问什么 ──

def brought(workdir: str, base: str, head: str, config) -> Brought:
    """从分叉的地方到 head 改了什么。分支上合并过 main 也不要紧，别人的改动不算进来"""
    fork = run_git(workdir, ['merge-base', base, head]).strip()
    entries = parse_name_status(run_git(workdir, ['diff', '--name-status', '-z', '-M', '--no-ext-diff', fork, head]))
    interface = [entry['path'] for entry in entries if entry['status'] != 'D' and config.is_ui(entry['path'])]
    changes = collect_changes(workdir, base=fork, commit=head, config=config)
    if not changes:
        return Brought([], [], {1: PRIVACY} if entries else {})
    return Brought([change.path for change in changes], [describe_change(change) for change in changes],
                   questions(config, changes, interface), settled_by_scripts(config))


def questions(config, changes: List[Change], interface: List[str]) -> Dict[int, str]:
    """通用几问，接着是本项目自己的（guard.json 的 commit_questions），改了界面再多一问。每问后面写着什么时候才问"""
    soft = config.shrink_only_from
    every = [
        ('逐个列出改动的代码文件，每个用一句话说它管什么事。有没有一个文件在干几件不搭界的事？一句话说不清、要用「和」连起两件事的，就该拆。', True),
        # 早就过线的不问：检查入口只许它变短
        (f'哪些文件超过 {soft} 行，或者比原来更长了？为什么不拆？', any((change.before or 0) <= soft < change.after for change in changes)),
        ('这次新写的逻辑，项目里原来有没有类似的实现？你搜了哪些关键词？', True),
        ('有没有直接引用别的模块内部的文件，或者让底层模块反过来依赖上层？', config.beyond_scripts(BOUNDARIES, [change.path for change in changes])),
        ('新功能和修的 bug，各对应哪一条测试？没有测试的，说明为什么。', True),
        (PRIVACY, True),
        *((question, True) for question in config.commit_questions),
        (config.ui_question, config.ui_question and config.beyond_scripts(INTERFACE, interface)),
    ]
    return {number: question for number, (question, needed) in enumerate(every, start=1) if needed}


def settled_by_scripts(config) -> List[str]:
    """哪些事是哪个脚本在查，一件一行"""
    length = f'超过 {config.shrink_only_from} 行的文件只许变短，超过 {config.line_limit} 行一律不行 ← scripts/guard/file_lines.py'
    return [length, *(f'{entry.what}{"（" + "、".join(entry.only) + "）" if entry.only else ""} ← {entry.where}' for entry in config.script_checked)]


def main_of(workdir: str, name: str = MAIN) -> Optional[str]:
    """拿来比的 main：先认 GitHub 上那份（本机的 main 常常落后），没有远端就用本机的；都没有返回 None"""
    return next((ref for ref in (f'refs/remotes/origin/{name}', f'refs/heads/{name}') if has_commit(workdir, ref)), None)


# ── 答了没有 ──

def read_answers(text: str, asked: Dict[int, str]) -> Dict[int, str]:
    """「拷问」一节里，「### 题号」一行起一条，写在它下面的才是回答；照抄下来的问题不算"""
    answers: Dict[int, str] = {}
    inside, current = False, 0
    for line in text.splitlines():
        number = _NUMBER.match(line) if inside else None
        if number:
            current = int(number[1])
        elif _SECTION.match(line):
            inside, current = True, 0
        elif _NEXT_SECTION.match(line):
            inside = False
        elif inside:
            for question in asked.values():
                line = line.replace(question, '')
            answers[current] = answers.get(current, '') + line + '\n'
    return answers


def lacking(text: str, pr: Brought) -> List[Tuple[int, str]]:
    """这份 PR 说明还差哪几问：[(题号, 差什么)]，答全了是空的"""
    answers = read_answers(text, pr.asked)
    out: List[Tuple[int, str]] = []
    seen: Dict[str, int] = {}
    for number in pr.asked:
        answer = answers.get(number, '')
        words = re.sub(r'[\W_]+', '', _NOT_ANSWER.sub('', answer))
        missed = unnamed(pr.code, answer) if number == 1 else []
        exposed = _LOCAL_PATH.search(answer) or any(pattern.search(answer) for pattern, _ in SECRET_PATTERNS)
        if len(words) < SHORTEST_ANSWER:
            out.append((number, '没写，或者太短'))
        elif words in seen:
            out.append((number, f'和第 {seen[words]} 条写成一样'))
        elif missed:
            out.append((number, f'没点到名：{"、".join(missed[:10])}' + (f' 等 {len(missed)} 个' if len(missed) > 10 else '')))
        elif exposed:
            out.append((number, '回答里带着本机的完整路径或密钥，PR 说明别人看得到，换个说法'))
        seen.setdefault(words, number)
    return out


def not_asked(text: str, pr: Brought) -> List[int]:
    """写了、这次却没问的题号：多半是凭记忆照旧题目写的，题目换过就会答非所问"""
    return [number for number in read_answers(text, pr.asked) if number and number not in pr.asked]


def unnamed(code: List[str], answer: str) -> List[str]:
    """第 1 问里没点到名的代码文件。写不写后缀都算；文件多的时候，说到它所在的文件夹也算"""
    def named(path):
        folder, name = os.path.split(path)
        words = [name, os.path.splitext(name)[0]] + (folder.split('/') if len(code) > NAME_EACH_UP_TO else [])
        return any(word and word in answer for word in words)
    return [path for path in code if not named(path)]


# ── 说给 AI 听的话 ──

def ask_text(pr: Brought) -> List[str]:
    """这个 PR 改了什么、要答哪几问、怎么写"""
    more = [f'  ……还有 {len(pr.lines) - SHOWN_FILES} 个'] if len(pr.lines) > SHOWN_FILES else []
    changed = ['这个 PR 要带进 main 的代码（改前 → 改后）：', *(f'  {line}' for line in pr.lines[:SHOWN_FILES]), *more] if pr.code else ['这个 PR 没动代码。']
    checked = ['', '脚本已经在查，跳过的题号不用答：', *(f'  {line}' for line in pr.by_script)] if pr.by_script else []
    return [*changed, '', '请对着全部改动逐条回答：', *(f'{number}. {question}' for number, question in pr.asked.items()), *checked, '', *how_to_write(pr)]


def lacking_text(missing: List[Tuple[int, str]], pr: Brought) -> List[str]:
    return ['还差：', *(f'{number}. {pr.asked[number]}\n   ← {why}' for number, why in missing)]


def how_to_write(pr: Brought) -> List[str]:
    few = len(pr.code) <= NAME_EACH_UP_TO
    naming = '' if not pr.code else '第 1 问要点到每个代码文件的名字。' if few else '代码文件多，第 1 问可以按文件夹成组说。'
    return ['写在 PR 说明最后，折起来放（空行要留着）：', '<details>', '<summary>拷问</summary>', '', '### 1', '回答写在题号下面', '', '</details>', '',
            f'每条都说出具体内容（文件名、职责、搜过的词、测试名），不能只答「是」「否」或「已检查」。{naming}',
            'PR 说明别人看得到：不写密钥、个人信息和本机的完整路径。没答全的 PR，GitHub 上的检查不会通过，合不进 main；'
            '开了以后又动到新的代码文件，把它补进第 1 问。']


# ── GitHub 上查 PR 时用 ──

def pull_request_event() -> Optional[dict]:
    """GitHub 这一轮检查是不是在查一个 PR：是就返回它交代的那份说明（PR 号、说明、基准……），不是返回 None"""
    if os.environ.get('GITHUB_EVENT_NAME') != 'pull_request':
        return None
    with open(os.environ['GITHUB_EVENT_PATH'], encoding='utf-8') as handle:
        return json.load(handle)['pull_request']


def lacking_in_pull_request(root: str, event: dict, config) -> Tuple[Brought, List[Tuple[int, str]], str]:
    """这个 PR 带了什么、还差哪几问；没取到最新说明的，第三样写着为什么"""
    # 检出的是 GitHub 替这个 PR 和 main 合出来的提交：它的上一个是 main，差出来的正好是这个 PR 的
    merged = try_git(root, ['rev-parse', 'HEAD']) == os.environ.get('GITHUB_SHA') and has_commit(root, 'HEAD^2')
    pr = brought(root, 'HEAD^1' if merged else event['base']['sha'], 'HEAD', config)
    body, trouble = live_body(event)
    return pr, lacking(body, pr), trouble


def live_body(event: dict) -> Tuple[str, str]:
    """PR 说明现取：补写了回答，只重跑没过的那一台就认，不用推新提交。取不到，就用这一轮开始时的那份，带上原因"""
    import urllib.request  # 用到才装：会话钩子每条命令都要跑一遍本文件，装它要多花几十毫秒
    token = os.environ.get('GITHUB_TOKEN') or os.environ.get('GH_TOKEN')
    request = urllib.request.Request(event['url'], headers={'Authorization': f'Bearer {token}'} if token else {})
    try:
        with urllib.request.urlopen(request, timeout=20) as answer:
            return json.load(answer).get('body') or '', ''
    except (OSError, ValueError) as error:
        return event.get('body') or '', (f'没取到最新的 PR 说明（{error}），看的是这一轮检查开始时的那份，后来补的不算；'
                                         '检查流程里跑这一步的那台要有 pull-requests: read 权限和 GITHUB_TOKEN')


def main(argv: List[str]) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, 'reconfigure'):
            stream.reconfigure(encoding='utf-8', errors='replace')
    import argparse  # 同上，用到才装
    parser = argparse.ArgumentParser(description='开 PR 前拷问：列出这条分支要答哪几问；给了说明文件，就核对里面答全没有')
    parser.add_argument('body', nargs='?', metavar='说明文件', help='写好的 PR 说明')
    parser.add_argument('--base', default=MAIN, help='要合进哪条分支，默认 main')
    args = parser.parse_args(argv)
    workdir = toplevel(os.getcwd())
    base = main_of(workdir, args.base) if workdir else None
    if base is None:
        print(f'找不到要比的 {args.base}：在项目目录里、有 {args.base} 分支时再跑')
        return 1
    pr = brought(workdir, base, 'HEAD', guard_config.load())
    if not pr.asked:
        print(f'这条分支和 {args.base} 比没有改动，不用答')
        return 0
    if not args.body:
        print('\n'.join(ask_text(pr)))
        return 0
    with open(args.body, encoding='utf-8') as handle:
        text = handle.read()
    missing, extra = lacking(text, pr), not_asked(text, pr)
    if missing:
        print('\n'.join(lacking_text(missing, pr)))
    if extra:
        print(f'第 {"、".join(map(str, extra))} 条这次没问。题目跟着改动出，可能换过：不带文件再跑一遍看题，对一对每条答的是不是它，没问的删掉')
    if not missing and not extra:
        print('拷问都答全了')
    return 1 if missing or extra else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
