#!/usr/bin/env python3
"""开 PR 前拷问（会话钩子；登记在 docs/agents/钩子登记册.md）。

挂在 AI 执行命令之前：Claude Code 的 .claude/settings.json、Codex 的 .codex/hooks.json，
两边都是 PreToolUse 钩子、匹配 Bash，从标准输入拿到这次要执行的命令。
AI 给本仓库开 PR（gh pr create）时，说明里的「拷问」没答全就拦下（退出码 2，说明写到 stderr，AI 看得到），
列出这个 PR 改了哪些代码、要答哪几问、还差哪几条；答全了才放行。中途提交、合并 main、试跑都不问。
问什么、怎么算答全在 pr_review.py，这里只管认出开 PR 的命令、找到说明写在哪，以及按 guard.json 的 review_copies 另留一份给用户翻。

它只求问得早：开 PR 之前就改掉，不用等 GitHub 查完再回头补。命令写在脚本文件里它看不见，由检查入口 scripts/check.py 拦。
范围：同一仓库另开的 worktree 也算本仓库（按 git 公共目录认）；别的仓库不管。
"""
from __future__ import annotations

import contextlib
import datetime
import itertools
import os
import re
import sys
from typing import List, Optional

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # 用 python3 -I 启动时也找得到同目录的模块

import guard_config  # noqa: E402
from guard_git import common_dir, has_commit, main_root, toplevel, try_git  # noqa: E402
from hook_runtime import ROOT, block_with, command_of, cwd_of, read_hook_input, utf8_stdio  # noqa: E402
from pr_review import MAIN, Brought, ask_text, brought, how_to_write, lacking, lacking_text, main_of, read_answers  # noqa: E402
from shell_words import Call, list_calls, resolve_dir  # noqa: E402

HOOK_NAME = '开 PR 前拷问'


def main() -> None:
    utf8_stdio()
    payload = read_hook_input()
    command = command_of(payload)
    if not re.search(r'\bgh\b', command) or not re.search(r'\bpr\b', command):
        sys.exit(0)
    try:
        for call in list_calls(command, cwd_of(payload)):
            if call.program == 'gh' and call.subcommand == 'pr' and call.args[:1] in (['create'], ['new']):
                review(command, call)
    except Exception as error:  # noqa: BLE001
        # 认出可能是开 PR 以后出的错，宁可拦下也不悄悄放过：拦下时用户和 AI 都看得见
        block('钩子出错', str(error).split('\n')[0], [f'开 PR 前拷问钩子自身出错：{error}', '请把这条报错告诉用户，修好钩子再开 PR。'])
    sys.exit(0)


def review(command: str, call: Call) -> None:
    """放行就返回；要拦就把话说清楚并退出"""
    if '--help' in call.args or not _is_ours(call):
        return
    workdir = toplevel(call.dir) if _in_this_repo(call.dir) else str(ROOT)  # 人在别处、用 -R 写明了本仓库：分支按名字找，从哪看都一样
    head, base = _head(workdir, option(call.args, '-H', '--head')), main_of(workdir, option(call.args, '-B', '--base') or MAIN)
    if base is None:
        return
    config = guard_config.load()
    pr = brought(workdir, base, head, config)
    if not pr.asked:
        return
    text = min(_visible_texts(command, call), key=lambda seen: len(lacking(seen, pr)))
    missing = lacking(text, pr)
    if not missing:
        keep(workdir, config, title_of(workdir, head, call), head, pr, text)
    elif len(missing) == len(pr.asked):
        block('拷问', f'{len(pr.code)} 个代码文件', [f'【{HOOK_NAME}】先停一下，这个 PR 还没开成。', '', *ask_text(pr), '', *HOW])
    else:
        numbers = '、'.join(str(number) for number, _ in missing)
        block('没答全', f'第 {numbers} 问', [f'【{HOOK_NAME}】还没答全，这个 PR 还没开成。', *lacking_text(missing, pr), '', *how_to_write(pr), *HOW])


HOW = ['先把说明写成文件，再单独执行 gh pr create --body-file <文件的完整路径>：和写文件放在一条命令里、或路径里有变量，这里可能看不见写了什么。']


def _is_ours(call: Call) -> bool:
    named = option(call.args, '-R', '--repo')
    if named:
        return _slug(named) == _slug(try_git(ROOT, ['remote', 'get-url', 'origin']) or '')
    if call.dir is None:
        block('看不懂命令', '开 PR 的目录里有变量', ['这条命令在哪个目录开 PR，钩子认不出来（路径里有变量或命令替换）。请先 cd 到写全的路径，再开 PR。'])
    return _in_this_repo(call.dir)


def _in_this_repo(folder: Optional[str]) -> bool:
    return folder is not None and common_dir(folder) is not None and common_dir(folder) == common_dir(ROOT)


def _slug(text: str) -> str:
    """仓库的「账号/名字」，不管写成网址、git@ 开头的还是只写名字"""
    return '/'.join(re.split(r'[/:]', text.strip().rstrip('/').removesuffix('.git'))[-2:]).lower()


def _head(workdir: str, named: Optional[str]) -> str:
    """PR 要合进去的是哪条分支：写明了的按名字找（worktree 里检出着的分支，整个仓库都看得到），没写就是当前的"""
    branch = (named or '').rpartition(':')[2]
    return next((ref for ref in (f'refs/heads/{branch}', f'refs/remotes/origin/{branch}') if branch and has_commit(workdir, ref)), 'HEAD')


def option(args: List[str], short: str, long: str) -> Optional[str]:
    """一个选项的值：-F x、-Fx、--body-file x、--body-file=x 都认；没写返回 None"""
    for i, word in enumerate(args):
        if word in (short, long):
            return args[i + 1] if i + 1 < len(args) else None
        if word.startswith(f'{long}='):
            return word[len(long) + 1:]
        if word.startswith(short) and not word.startswith('--'):
            return word[len(short):]
    return None


def _visible_texts(command: str, call: Call) -> List[str]:
    """看得见的说明：命令里直接写着的（--body，或同一条命令里正往文件里写的），和 --body-file 指的文件"""
    texts = [command]
    path = resolve_dir(option(call.args, '-F', '--body-file'), call.dir or os.sep)
    if path and os.path.isfile(path):
        with open(path, encoding='utf-8', errors='replace') as handle:
            texts.append(handle.read())
    return texts


def title_of(workdir: str, head: str, call: Call) -> str:
    title = option(call.args, '-t', '--title') or ''
    return title if title and '$' not in title else (try_git(workdir, ['log', '-1', '--no-merges', '--format=%s', head]) or '没写标题')


def keep(workdir: str, config, title: str, head: str, pr: Brought, text: str) -> None:
    """问的和答的合成一份，收进主目录交换区里那天的文件夹，文件名是几点几分加 PR 标题。guard.json 的 review_copies 没写就不留"""
    if not config.review_copies:
        return
    now = datetime.datetime.now()
    branch = try_git(workdir, ['rev-parse', '--abbrev-ref', head])
    where = '没在分支上' if branch == 'HEAD' else f'分支 {branch}'
    answers = read_answers(text, pr.asked)
    body = [f'# {title}', '', f'{now:%Y-%m-%d %H:%M} 开 PR，{where}，在 {os.path.basename(workdir)} 里开的。', '']
    body += [f'- {line}' for line in pr.lines]
    for number, question in enumerate(pr.asked, start=1):
        body += ['', f'## {number}. {question}', '', answers[number].strip()]
    name = f'{now:%H%M} ' + ' '.join(re.sub(r'[\\/:*?"<>|\x00-\x1f]', ' ', title).split())[:50]
    for root in (main_root(workdir), workdir):  # 关在沙箱里的 AI 写不进主目录，那就收在它自己的工作区
        folder = os.path.join(root, config.exchange_dir, config.review_copies, f'{now:%Y-%m-%d}')
        with contextlib.suppress(OSError):
            os.makedirs(folder, exist_ok=True)
            tails = itertools.chain([''], (f'-{n}' for n in itertools.count(2)))
            path = next(path for path in (os.path.join(folder, f'{name}{tail}.md') for tail in tails) if not os.path.exists(path))
            with open(path, 'w', encoding='utf-8') as handle:
                handle.write('\n'.join(body) + '\n')
            return


def block(event: str, detail: str, lines: List[str]) -> None:
    block_with(HOOK_NAME, event, detail, '\n'.join(lines))


if __name__ == '__main__':
    main()
