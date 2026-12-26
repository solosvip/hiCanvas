"""开 PR 前拷问的规则本体 pr_review.py，和 GitHub 上那道关（检查入口里的「开 PR 前拷问」一项）。

防的问题：答得敷衍也算数（只答「没有」、几条写成一样、照抄问题、漏掉一半文件）；回答把本机路径、密钥带进别人看得到的 PR 说明；
把 main 上别人的改动也算到这个 PR 头上；说明补好了、重跑还照旧的判；脚本查得出的还拿去问 AI，或者脚本管不到的反倒没人问了。
"""
import json
import os
import shutil
import sys
import unittest
from pathlib import Path

import guard_config
import pr_review
from pr_review import PRIVACY, Brought

from .helpers import KIT_ROOT, TempRepo, answered, fixed_guard_config, fixed_guard_raw, make_temp_dir, run

CONFIG = fixed_guard_config()


def with_scripts(*entries):
    """测试用的配置，另登记几件脚本已经查死的事"""
    return guard_config.from_dict({**fixed_guard_raw(), 'script_checked': {'说明': '测试用', '值': list(entries)}})


def ask(*questions):
    return dict(enumerate(questions, start=1))


def lacking_numbers(text, pr):
    return [number for number, _ in pr_review.lacking(text, pr)]


class AnswersTest(unittest.TestCase):
    pr = Brought(['src/pay.py', 'src/pay_test.py'], ['src/pay.py：1 → 2 行', 'src/pay_test.py：1 → 2 行'], ask('各管什么？', '变长了吗？', PRIVACY))

    def lacking(self, **changed):
        return dict(pr_review.lacking(answered(self.pr, {int(key[1:]): words for key, words in changed.items()}), self.pr))

    def test_full_answers_pass(self):
        self.assertEqual(self.lacking(), {})

    def test_careless_answers_are_named(self):
        self.assertEqual(list(self.lacking(q2=None)), [2], '没写')
        self.assertEqual(list(self.lacking(q2='没有变长。')), [2], '太短')
        self.assertEqual(list(self.lacking(q3=PRIVACY)), [3], '照抄问题')
        self.assertEqual(list(self.lacking(q2='<details><summary></summary></details>')), [2], '网页标签不算字')
        self.assertIn('写成一样', self.lacking(q2='都看过了没有问题', q3='都看过了，没有问题。')[3])
        self.assertIn('src/pay_test.py', self.lacking(q1='pay.py：管收钱这一件事')[1])
        self.assertNotIn(1, self.lacking(q1='pay 管收钱，pay_test 是它的测试'), '不写后缀也算点到名')

    def test_private_things_in_an_answer_are_sent_back(self):
        home = '/Us' + 'ers/someone/Documents/x'
        self.assertIn('别人看得到', self.lacking(q3=f'没有写进去，只在 {home} 里试过')[3])
        self.assertIn('别人看得到', self.lacking(q3='没有写进去，试的时候用的是 ghp_' + 'a' * 36)[3])
        self.assertEqual(self.lacking(q3='没有写进去，检查机上的 /home/' + 'runner/x 不是谁的电脑'), {})

    def test_only_the_review_section_counts(self):
        full = answered(self.pr)
        self.assertEqual(lacking_numbers(full.replace('拷问', '别的'), self.pr), [1, 2, 3], '写在别处的不算')
        self.assertEqual(lacking_numbers('## 1. 背景\n' + '说明' * 20 + '\n## 拷问\n', self.pr), [1, 2, 3], '说明里自己编的号不算')
        plain = full.replace('<details>\n<summary>拷问</summary>', '## 开 PR 前拷问').replace('</details>', '')
        self.assertEqual(lacking_numbers(plain, self.pr), [], '不折起来、写成一节也行')
        self.assertEqual(lacking_numbers(plain.replace('### ', '## 第 '), self.pr), [], '题号的写法宽一点')
        no_last = answered(self.pr, {3: ''}).replace('</details>', '') + '\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n'
        self.assertEqual(lacking_numbers(no_last, self.pr), [3], '工具自动加的署名不算最后一条的回答')
        cut = answered(self.pr, {3: ''}).replace('</details>', '') + '\n## 需要你测\n打开首页看一眼，应该和原来一样\n'
        self.assertEqual(lacking_numbers(cut, self.pr), [3], '下一节的字不算最后一条的回答')

    def test_many_files_may_be_named_by_folder(self):
        code = [f'web/page/part{i}.py' for i in range(pr_review.NAME_EACH_UP_TO + 1)]
        many = Brought(code, code, ask('各管什么？'))
        self.assertEqual(lacking_numbers(answered(many, {1: 'page 里是页面的各个部分，一个文件一块'}), many), [])
        few = Brought(code[:-1], code[:-1], ask('各管什么？'))
        self.assertEqual(lacking_numbers(answered(few, {1: 'page 里是页面的各个部分，一个文件一块'}), few), [1], '文件不多就要一个个说')


class RepoCase(unittest.TestCase):
    def setUp(self):
        self.temp = make_temp_dir('guard-pr-review-')
        self.addCleanup(shutil.rmtree, self.temp, ignore_errors=True)
        self.repo = TempRepo(os.path.join(self.temp, 'repo'), files={'src/a.py': 100, 'src/old.py': 40, 'README.md': 3})
        self.repo.git('switch', '-q', '-c', 'feat/x')

    def commit(self, message='改', **files):
        for path, count in files.items():
            self.repo.write(path, count)
        self.repo.git('add', '-A')
        self.repo.free_git('commit', '-q', '-m', message)


class BroughtTest(RepoCase):
    def brought(self, head='HEAD'):
        return pr_review.brought(self.repo.dir, 'main', head, CONFIG)

    def test_whole_branch_is_one_piece(self):
        self.assertEqual(self.brought().asked, {}, '什么都没改，没什么好问的')
        self.commit(**{'src/a.py': 110})
        self.repo.git('mv', 'src/old.py', 'src/new.py')
        self.commit(**{'src/a.py': 120, 'src/b.py': 7, 'README.md': 9})
        pr = self.brought()
        self.assertEqual(pr.lines, ['src/a.py：100 → 120 行', 'src/b.py（新文件）：7 行', 'src/new.py（由 src/old.py 改名）：40 → 40 行'],
                         '几次提交合起来算一次，只列代码')
        self.assertEqual(list(pr.asked), [1, 3, 4, 5, 6])
        self.repo.git('switch', '-q', 'main')
        self.assertEqual(self.brought('feat/x'), pr, '人在别的分支上，也问得出这条分支')

    def test_changes_that_came_from_main_are_not_this_pull_requests(self):
        self.commit(**{'src/a.py': 110})
        self.repo.git('switch', '-q', 'main')
        self.commit(**{'src/old.py': 50, 'src/others.py': 30})
        self.repo.git('switch', '-q', 'feat/x')
        self.assertEqual(self.brought().code, ['src/a.py'], 'main 往前走了，这条分支还没跟上')
        self.repo.free_git('merge', '-q', '-m', '跟上 main', 'main')
        self.assertEqual(self.brought().code, ['src/a.py'], '跟上以后')

    def test_what_is_asked_depends_on_what_changed(self):
        self.commit(**{'README.md': 9})
        self.assertEqual(self.brought().asked, {1: PRIVACY}, '没动代码只问一条')
        self.repo.git('rm', '-q', 'src/old.py')
        self.commit()
        self.assertEqual(self.brought().asked, {1: PRIVACY}, '只是删掉代码，没有要说职责的文件')
        self.commit(**{'web/page.css': 5})
        self.assertEqual(self.brought().asked[7], CONFIG.ui_question, '改了界面多一问')

    def test_length_is_asked_only_when_a_file_just_grew_past_the_soft_line(self):
        for before, after, asked, case in [(499, 500, False, '没过线'), (500, 501, True, '刚过线'), (None, 501, True, '新文件一来就过线'),
                                           (600, 590, False, '早就过线的只许变短，检查入口在查')]:
            with self.subTest(case):
                self.repo.git('switch', '-q', 'main')
                if before:
                    self.commit(**{'src/a.py': before})
                self.repo.git('switch', '-q', '-C', 'feat/x')
                self.commit(**{'src/a.py' if before else 'src/fresh.py': after})
                self.assertEqual(2 in self.brought().asked, asked)

    def test_what_scripts_settle_is_not_asked(self):
        boundaries = {'事': '越过入口引用', '查它的': 'web/rules.cjs', '代替': '依赖方向', '只管': ['web/']}
        styles = {'事': '写死的颜色', '查它的': 'tools/styles.py', '代替': '界面', '只管': ['web/']}
        config = with_scripts(boundaries, styles, {'事': '禁用的依赖', '查它的': 'tools/deps.py'})
        self.commit(**{'web/page.css': 5, 'web/page.js': 5})
        pr = pr_review.brought(self.repo.dir, 'main', 'HEAD', config)
        self.assertEqual(list(pr.asked), [1, 3, 5, 6], '改动全在脚本管得到的地方；跳过的题号空着，别的题号不跟着变')
        self.assertEqual(pr.asked[6], PRIVACY)
        said = '\n'.join(pr_review.ask_text(pr))
        for words in ['越过入口引用（web/）', 'tools/styles.py', '禁用的依赖', '跳过的题号']:
            self.assertIn(words, said, '要看得见哪些事是谁在查')
        self.commit(**{'src/new.py': 5})
        self.assertEqual(list(pr_review.brought(self.repo.dir, 'main', 'HEAD', config).asked), [1, 3, 4, 5, 6], '有代码落在外面，那一问照样问')
        self.commit(**{'app/page.css': 5})
        self.assertEqual(list(pr_review.brought(self.repo.dir, 'main', 'HEAD', config).asked), [1, 3, 4, 5, 6, 7], '有界面落在外面也一样')
        everywhere = with_scripts({key: words for key, words in boundaries.items() if key != '只管'})
        self.assertNotIn(4, pr_review.brought(self.repo.dir, 'main', 'HEAD', everywhere).asked, '没写只管哪里，就是全管')
        no_ui = guard_config.from_dict({**fixed_guard_raw(), 'ui_question': {'说明': '测试用', '值': ''}})
        self.assertNotIn(7, pr_review.brought(self.repo.dir, 'main', 'HEAD', no_ui).asked, '界面那一问写成空的，就不问')

    def test_what_scripts_settle_has_to_be_registered_properly(self):
        for wrong in ['一句话', {'事': '写死的颜色'}, {'查它的': 'tools/x.py'}, {'事': 'x', '查它的': 'y', '代替': '职责'}, {'事': 'x', '查它的': 'y', '只管': 'web/'}]:
            with self.subTest(wrong), self.assertRaisesRegex(ValueError, 'script_checked'):
                with_scripts(wrong)

    def test_command_line(self):
        self.commit(**{'src/a.py': 110})
        script = [sys.executable, 'scripts/guard/pr_review.py']
        listed = self.repo.run(script)
        self.assertEqual(listed.returncode, 0, listed.stderr)
        self.assertIn('src/a.py：100 → 110 行', listed.stdout)
        self.assertIn(f'6. {PRIVACY}', listed.stdout)
        body = os.path.join(self.temp, 'body.md')
        for text, code in [('## 做了什么\n', 1), (answered(self.brought()), 0)]:
            Path(body).write_text(text, encoding='utf-8')
            self.assertEqual(self.repo.run([*script, body]).returncode, code, text)
        Path(body).write_text(answered(self.brought(), {2: '照旧题号写的，这次没问这一条', 9: '以前有的一问，现在没有了'}), encoding='utf-8')
        checked = self.repo.run([*script, body])
        self.assertEqual(checked.returncode, 1, '凭记忆照旧题号写，会答非所问')
        self.assertIn('第 2、9 条', checked.stdout)


class OnGitHubTest(RepoCase):
    """GitHub 上那道关：检出的是它替 PR 和 main 合出来的提交，说明从网上现取"""

    def setUp(self):
        super().setUp()
        shutil.copy2(KIT_ROOT / 'scripts' / 'check.py', os.path.join(self.repo.dir, 'scripts', 'check.py'))
        self.commit(**{'src/a.py': 110})
        base = self.repo.git('rev-parse', 'main').strip()
        self.pr = pr_review.brought(self.repo.dir, 'main', 'HEAD', CONFIG)
        # PR 开了以后 main 又走了一步：GitHub 交代的基准还是旧的，合出来的提交却带着新 main
        self.repo.git('switch', '-q', 'main')
        self.commit(**{'src/others.py': 30})
        self.repo.git('switch', '-q', '--detach')
        self.repo.free_git('merge', '-q', '--no-ff', '-m', '合', 'feat/x')
        self.live = Path(self.temp, 'live.json')
        self.event = {'number': 7, 'url': self.live.as_uri(), 'body': '', 'base': {'sha': base}}

    def check(self, *flags, **env):
        event = Path(self.temp, 'event.json')
        event.write_text(json.dumps({'pull_request': self.event}), encoding='utf-8')
        merged = self.repo.git('rev-parse', 'HEAD').strip()
        env = {'GITHUB_EVENT_NAME': 'pull_request', 'GITHUB_EVENT_PATH': str(event), 'GITHUB_SHA': merged, **env}
        return run([sys.executable, 'scripts/check.py', *(flags or ['--review-only'])], self.repo.dir, env_extra=env).stdout

    def test_unanswered_pull_request_does_not_pass(self):
        self.live.write_text(json.dumps({'body': '## 做了什么\n改了 a\n'}), encoding='utf-8')
        said = self.check()
        self.assertTrue(said.startswith('✗'), said)
        self.assertIn(f'6. {PRIVACY}', said)
        self.assertIn('gh pr edit 7 --body-file', said, '要说清怎么补')
        self.assertNotIn('src/others.py', said)
        self.assertIn(said, self.check('--base', self.event['base']['sha']), '平时和别的几项一起查')

    def test_the_live_description_counts(self):
        self.live.write_text(json.dumps({'body': answered(self.pr)}), encoding='utf-8')
        self.assertTrue(self.check().startswith('✓'), '开检查以后才补的回答，重跑就认；main 上别人的文件不用点名')
        self.live.unlink()
        said = self.check()
        self.assertTrue(said.startswith('✗'), '取不到就看这一轮开始时的那份')
        self.assertIn('没取到最新的 PR 说明', said, '说清为什么补了还不认')
        self.event['body'] = answered(self.pr)
        self.assertTrue(self.check().startswith('✓'))

    def test_only_asked_of_pull_requests(self):
        self.assertIn('跳过', self.check(GITHUB_EVENT_NAME='push'))

    def test_a_check_that_stands_in_for_a_question_must_still_be_there(self):
        guard_json = Path(self.repo.dir, 'scripts/guard/guard.json')
        raw = {**fixed_guard_raw(), 'script_checked': {'说明': '测试用', '值': [{'事': '越过入口引用', '查它的': 'web/rules.cjs', '代替': '依赖方向'}]}}
        guard_json.write_text(json.dumps(raw, ensure_ascii=False), encoding='utf-8')
        for said in [self.check(GITHUB_EVENT_NAME='push'), self.check()]:
            self.assertTrue(said.startswith('✗'), said)
            self.assertIn('越过入口引用', said)
            self.assertIn('web/rules.cjs', said)
        self.repo.write('web/rules.cjs', 3)
        self.assertTrue(self.check(GITHUB_EVENT_NAME='push').startswith('✓'))

    def test_old_answers_still_count_when_fewer_questions_are_asked(self):
        self.live.write_text(json.dumps({'body': answered(self.pr, {2: '照旧题号写的，这次没问这一条'})}), encoding='utf-8')
        self.assertTrue(self.check().startswith('✓'), '题目变少以前开的 PR，不会因此变红')


if __name__ == '__main__':
    unittest.main()
