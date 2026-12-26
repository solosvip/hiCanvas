"""开 PR 前拷问的会话钩子：在临时仓库里真的运行 hook_commit_review.py。规则本体的测试在 test_pr_review.py。

防的问题：AI 没自检就开 PR（靠自觉的环节实测会衰减到 0）；把同一条命令再执行一遍就混过去；说明明明答全了却因为写法认不出被拦；
误拦别的仓库、中途的提交。
"""
import json
import os
import shutil
import unittest
from pathlib import Path

import pr_review

from .helpers import REMINDER, TempRepo, answered, bash, fixed_guard_config, make_temp_dir, run_hook

SCRIPT = 'hook_commit_review.py'


class PullRequestHookTest(unittest.TestCase):
    def setUp(self):
        self.temp = make_temp_dir('guard-open-pr-')
        self.addCleanup(shutil.rmtree, self.temp, ignore_errors=True)
        self.repo = TempRepo(os.path.join(self.temp, 'repo'), files={'src/a.py': 100})
        self.repo.git('remote', 'add', 'origin', 'https://github.com/acme/demo.git')
        self.repo.git('switch', '-q', '-c', 'feat/x')
        self.repo.write('src/a.py', 120)
        self.repo.git('commit', '-qam', '改了 a')
        self.pr = pr_review.brought(self.repo.dir, 'main', 'HEAD', fixed_guard_config())
        self.full = '## 做了什么\n改了 a\n\n' + answered(self.pr)
        self.body = os.path.join(self.temp, 'body.md')

    def hook(self, command, **options):
        return run_hook(self.repo.dir, SCRIPT, bash(command) if isinstance(command, str) else command, **options)

    def assertPass(self, command, case, **options):
        result = self.hook(command, **options)
        self.assertEqual(result.returncode, 0, f'{case}：应当放行，实际 {result.returncode}：\n{result.stderr}')

    def assertAsked(self, command, must_have, case, **options):
        result = self.hook(command, **options)
        self.assertEqual(result.returncode, 2, f'{case}：应当拦下，实际 {result.returncode}：\n{result.stderr}')
        for text in [*must_have, REMINDER]:
            self.assertIn(text, result.stderr, case)
        return result.stderr

    def write_body(self, text):
        Path(self.body).write_text(text, encoding='utf-8')

    def test_other_commands_are_left_alone(self):
        for command in ['git commit -m "中途提交"', 'git add -A && git commit -am x', 'git merge main', 'gh pr view 3', 'gh pr checks 3 --watch',
                        'gh pr create --help', 'gh pr merge 3 --merge', 'echo "gh pr create"', 'git push -u origin feat/x']:
            with self.subTest(command=command):
                self.assertPass(command, '不是开 PR')
        self.assertPass({'tool_name': 'Read', 'tool_input': {'file_path': 'gh pr create'}}, '不是命令行工具')

    def test_asks_until_really_answered(self):
        command = f'gh pr create --title "改 a" --body-file {self.body}'
        self.write_body('## 做了什么\n改了 a\n')
        said = self.assertAsked(command, ['src/a.py：100 → 120 行', '1. ', f'6. {pr_review.PRIVACY}', '<summary>拷问</summary>'], '头一次')
        self.assertNotIn('7. ', said, '没改界面，不出现界面那一问')
        self.assertAsked(command, ['src/a.py'], '一条没答，原样再执行一遍照样拦')
        self.write_body(answered(self.pr, {1: '改了一个文件，管的是一件事', 5: None}))
        said = self.assertAsked(command, ['没点到名：src/a.py', '5. '], '答了一半')
        self.assertNotIn('2. ', said, '答好的不再问')
        self.write_body(self.full)
        self.assertPass(command, '答全了')
        lines = self.repo.read_log().strip().split('\n')
        self.assertEqual([line.split('｜')[1:3] for line in lines], [['开 PR 前拷问', '拷问']] * 2 + [['开 PR 前拷问', '没答全']], '每次拦下记一行，放行不记')

    def test_finds_the_description_however_it_is_written(self):
        self.write_body(self.full)
        fresh = os.path.join(self.temp, 'fresh.md')
        folder, name = os.path.split(self.body)
        for command in [
            f'gh pr create -t x -F {self.body}', f'gh pr create --body-file={self.body} --title x', f'gh pr new -F "{self.body}"',
            f'S={folder}; git push -q; gh pr create --body-file $S/{name}', f'S={folder}\nB="${{S}}/{name}"\ngh pr create -F "$B"',
            f'for i in 1 2 3; do gh pr create -F {self.body} && break; sleep 4; done', f'if true; then gh pr create -F {self.body}; fi',
            f'cat > {fresh} <<\'EOF\'\n{self.full}\nEOF\ngh pr create --body-file {fresh}', f'gh pr create -F - <<\'EOF\'\n{self.full}\nEOF',
            f'gh pr create --title x --body "$(cat <<\'EOF\'\n{self.full}\nEOF\n)"',
            {'tool_name': 'Bash', 'tool_input': {'command': ['bash', '-lc', f'gh pr create -F {self.body}']}},
        ]:
            with self.subTest(command=command):
                self.assertPass(command, '答全了，这种写法要看得见')
        for command in ['gh pr create --fill', 'gh pr create --title x --body "改了 a"', 'for i in 1 2; do gh pr create --fill && break; done',
                        f'cd {self.repo.dir} && gh pr create -w', 'bash -c "gh pr create --fill"', f'gh pr create -F {self.temp}/$n.md',
                        f'n=body; for n in 1 2; do gh pr create -F {self.temp}/$n.md; done',
                        f'gh pr create -F {self.temp}/没有这个文件.md']:
            with self.subTest(command=command):
                self.assertAsked(command, ['src/a.py：100 → 120 行', '单独执行 gh pr create'], '没答，或者看不见')

    def test_which_repository_and_branch(self):
        other = TempRepo(os.path.join(self.temp, 'other'), files={'src/x.py': 10}, kit=False)
        other.git('switch', '-q', '-c', 'feat/y')
        other.write('src/x.py', 50)
        other.git('commit', '-qam', 'x')
        self.assertPass('gh pr create --fill', '人在别的仓库', cwd=other.dir)
        self.assertPass(f'cd "{other.dir}" && gh pr create --fill', '先 cd 到别的仓库')
        self.assertPass('gh pr create --fill -R acme/other', '写明了是别的仓库')
        self.assertAsked('cd "$PROJECT_DIR" && gh pr create --fill', ['认不出'], '看不出是哪个仓库，宁可拦下')
        for repo in ['acme/demo', 'https://github.com/Acme/demo']:
            self.assertAsked(f'gh pr create --fill --head feat/x -R {repo}', ['src/a.py：100 → 120 行'], '人在别处，写明了是本仓库', cwd=other.dir)
        self.repo.git('switch', '-q', 'main')
        self.assertPass('gh pr create --fill', '和 main 一样，没有可问的')
        self.assertAsked('gh pr create --fill --head acme:feat/x', ['src/a.py：100 → 120 行'], '停在 main 上，替别的分支开')

    def test_worktree_and_newest_main(self):
        worktree = os.path.join(self.temp, 'wt')
        self.repo.git('worktree', 'add', '-q', '-b', 'feat/wt', worktree, 'main')
        Path(worktree, 'src/b.py').write_text('b = 1\n', encoding='utf-8')
        self.repo.git('add', '-A', cwd=worktree)
        self.repo.git('commit', '-qm', 'b', cwd=worktree)
        said = self.assertAsked('gh pr create --fill', ['src/b.py（新文件）：1 行'], '在 worktree 里开', cwd=worktree)
        self.assertNotIn('src/a.py', said)
        # 本机的 main 落后：GitHub 上的 main 已经有 src/a.py 那次改动，不该再算到这个 PR 头上
        self.repo.git('update-ref', 'refs/remotes/origin/main', 'feat/x')
        self.assertPass('gh pr create --fill', '和 GitHub 上的 main 一样')

    def copies(self, top):
        return sorted(Path(top, '项目测试文件', '拷问留底').rglob('*.md'))

    def test_keeps_a_copy_for_the_user_when_asked_to(self):
        self.write_body(self.full)
        worktree = os.path.join(self.temp, 'wt')
        self.repo.git('worktree', 'add', '-q', '--detach', worktree, 'feat/x')
        command = f'gh pr create --title "改: a/b" -F {self.body}'
        self.assertPass(command, '没说要留')
        self.assertFalse(Path(self.repo.dir, '项目测试文件').exists())
        guard_json = Path(self.repo.dir, 'scripts/guard/guard.json')
        raw = json.loads(guard_json.read_text(encoding='utf-8'))
        raw['review_copies'] = {'说明': '测试用', '值': '拷问留底'}
        guard_json.write_text(json.dumps(raw, ensure_ascii=False), encoding='utf-8')
        self.assertPass(command, '头一份', cwd=worktree)
        self.assertPass(f'T=$(git log -1 --format=%s); gh pr create --title "$T" -F {self.body}', '标题写成变量，就用提交的标题')
        kept = self.copies(self.repo.dir)
        self.assertEqual(sorted(path.name[5:] for path in kept), ['改 a b.md', '改了 a.md'], '都收在主目录，文件名用得了')
        text = kept[0].read_text(encoding='utf-8')
        for words in ['src/a.py：100 → 120 行', f'## 6. {pr_review.PRIVACY}', '第 6 问的回答']:
            self.assertIn(words, text, '问和答都要在')
        self.assertPass(f'gh pr create --title "改了 a" -F {self.body}', '同名再来一份')
        self.assertEqual(len(self.copies(self.repo.dir)), 3, '不盖掉原来的')

    def test_own_failure_is_not_let_through(self):
        Path(self.repo.dir, 'scripts/guard/guard.json').write_text('{', encoding='utf-8')
        self.assertAsked('gh pr create --fill', ['自身出错'], '钩子坏了要看得见')
        self.assertPass('git status', '和开 PR 无关的命令不受牵连')


if __name__ == '__main__':
    unittest.main()
